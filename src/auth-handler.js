var jwt = require("jsonwebtoken");
var Bcrypt = require("bcryptjs");
// var TwoFactor = require('node-2fa');
var mysqlQuery = require('./lib/mysql-query')
var notp = require('notp');
var b32 = require('thirty-two');
const aws = require('aws-sdk');
const respUtil = require('./lib/resp-util');

const BAN_RULE = {
    max_failure : 10,
    time_span : 1000 * 3600, // 1 hour
    max_byte_stored: 200
};

var msg = {
    client_authfail: 'invalid password',
    authfail: {
        jp: 'ユーザ名（メールアドレス）、或いはパスワードは正しくありません',
        en: 'Login ID or Password is not corerct.'
    },
    banned: {
        jp: '一定時間内にログイン失敗の回数は多いので、しばらくお待ち、再ログインしてください',
        en: 'Login failed too many times, please try again after a while.'
    },
    verifyfail: 'invalid one time password',
    mailInvalid: {
        jp: 'メールアドレスは有効ではありません。アカウントを更新するように、管理者に連絡してください。',
        en: 'E-mail address is not validated. Please contact administrator if you want to change E-mail address.'
    },
    confirm: {
        jp: 'メールアドレスの有効性は確認するため、確認メールを送信しました。メールを届けた場合ご返信ください。もし届けていない場合、再送するように管理者に連絡してください。',
        en: 'A validation is sent to your mail box. Please reply if received the validation mail. Please contact administrator if you want to send the validation mail again.'
    },
    confirming: {
        jp: 'メールアドレスの有効性は確認中です。確認メールを届けた場合ご返信ください。もし届けていない場合、再送するように管理者に連絡してください。',
        en: 'The E-mail address validation is not finished. Please reply if you have received the validation mail. Please contact administrator if you want to send the validation mail again.'
    },
    notAvailable: {
        jp: '複数メールアドレスの有効性確認は、管理者に連絡してください。',
        en: 'To validate more than one E-mail address, please contact administrator.'
    },
    serviceErr: {
        jp: 'メールサービスエラー',
        en: 'Mail service Error'
    }
}
var timeLimit = 100;

var generateToken = function(secret) {
    if (!secret || !secret.length) return null;
    var unformatted = secret.replace(/\W+/g, '').toUpperCase();
    var bin = b32.decode(unformatted);
    return {
        token: notp.totp.gen(bin, {
            time: timeLimit
        })
    };
};

function verifyToken(secret, token, window) {
    if (!secret || !secret.length || !token || !token.length) return null;
    if (!window) window = 4;
    var unformatted = secret.replace(/\W+/g, '').toUpperCase();
    var bin = b32.decode(unformatted);
    token = token.replace(/\W+/g, '');
    return notp.totp.verify(token, bin, {
        window: window,
        time: timeLimit
    });
};

function getRes(code, body) {
    return {
        headers: { 
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*"
        },
        statusCode: code,
        body: JSON.stringify(body)
    };
}

function getErrRes(code, body) {
    return {
        headers: { 
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*"
        },
        statusCode: code,
        body: JSON.stringify(body)
    };
}

module.exports.clientAuth = (event, context, callback) => {
    console.log(event.body);
    var bd = (typeof event.body === 'string') ? JSON.parse(event.body) : event.body
    console.log(bd);
    if (!bd || !bd.password) {
        context.succeed(getErrRes(401, { "msg": msg.client_authfail }));
        return;
    }

    var sql = `SELECT password, prjids from client_auth where plaintext=${mysqlQuery.formatParam(bd.password)}`;
    mysqlQuery.getCustomQueryResult(sql).then((result) => {
        if (!result || result.length === 0) {
            // no password
            context.succeed(getErrRes(401, { "msg": msg.client_authfail }));
            return;
        }
        Bcrypt.compare(bd.password, result[0].password, function (error, ok) {
            if (error || !ok) {
                context.succeed(getErrRes(401, { "msg": msg.client_authfail }));
                return;
            }
            var token = jwt.sign({
                "authorized": true,
                "prjids": result[0].prjids
            }, process.env.jwt_secret, {});
            context.succeed(getRes(200, { "token": token }));
            return;
        });
    });
}

function authenticate (event, context, callback) {
    var bd = (typeof event.body === 'string') ? JSON.parse(event.body) : event.body
    if (!bd || !bd.username || !bd.password) {
        context.succeed(getErrRes(401, { "msg": msg.authfail }));
        return;
    }
    const clientIp = event.requestContext.identity.sourceIp;
    var sql = 'SELECT password, is2fa, privilege, totp_secret, ' +
        'limit_prj,limit_loc,limit_grp,limit_corp from user where username=' +
        mysqlQuery.formatParam(bd.username);

    Promise.all([
        getBlackListByIp(clientIp),
        mysqlQuery.getCustomQueryResult(sql)])
    .then((res) => {
        var blackListRec = res[0];
        if (blackListRec && blackListRec[0] && isBanned(blackListRec[0])) {
            context.succeed(getErrRes(401, { "msg": msg.banned }));
            return;
        }

        var result = res[1];
        if (!result || result.length === 0) {
            console.log('error or no result:');
            addBlackListRecord(clientIp, blackListRec[0]).then(() => {
                context.succeed(getErrRes(401, { "msg": msg.authfail }));
            });
            return;
        }

        Bcrypt.compare(bd.password, result[0].password, function (error, ok) {
            if (error || !ok) {
                addBlackListRecord(clientIp, blackListRec[0]).then(() => {
                    context.succeed(getErrRes(401, { "msg": msg.authfail }));
                });
                return;
            }
            var login_info = {
                "username": bd.username,
                "authorized": result[0].is2fa !== 1,
                "privilege": result[0].privilege,
                "limit_corp": result[0].limit_corp,
                "limit_prj": result[0].limit_prj,
                "limit_loc": result[0].limit_loc,
                "limit_grp": result[0].limit_grp
            };
            var token = jwt.sign(login_info, process.env.jwt_secret, {});
            login_info['is2fa'] = result[0].is2fa === 1 ? 1 : 0;
            login_info['token'] = token;
            console.log(login_info);
            if (result[0].is2fa !== 1) {
                context.succeed(getRes(200, login_info));
                return;
            }

            var otp = generateToken(result[0].totp_secret);
            var payload = {
                content: `一時パスワードは ${otp.token} です。10分以内にお使ってください。`,
                title: "一時パスワードのお知らせ(従業員モニタリング)"
            }
            sendValidMail(bd.username, [bd.username], [], [], payload)
                .then(() => {
                    context.succeed(getRes(200, login_info));
                }).catch((err) => {
                context.succeed(err);
            });
        });
    });
};

/***
 *
 * @param fromAddr string
 * @param toAddr array of string
 * @param ccAddr array of string
 * @param bccAddr array of string
 * @param payload {content:'content', title:'content'}
 * @returns {Promise<any>}
 */
function sendValidMail (fromAddr, toAddr, ccAddr, bccAddr, payload) {
    return new Promise((resolve, reject) => {
        var s3secret = process.env.S3_SECRET.split(',');
        aws.config.update({region: 'us-east-1'});
        var ses = new aws.SES({
            apiVersion: '2010-12-01',
            accessKeyId: s3secret[0],
            secretAccessKey: s3secret[1]
        });
        var checkAddr = [fromAddr].concat(toAddr).concat(ccAddr).concat(bccAddr);
        checkAddr = checkAddr.filter(function(item, pos) {
            return checkAddr.indexOf(item) == pos;
        })
        ses.getIdentityVerificationAttributes({ Identities: checkAddr }, (err, data) => {
            if (err) {
                // not a mail format
                console.log(err);
                reject(getErrRes(403, {"msg": msg.mailInvalid}));
                return;
            }
            var va = data && data.VerificationAttributes ? data.VerificationAttributes : null;
            if (!va) {
                reject(getErrRes(502, {"msg": msg.serviceErr}));
                return;
            }

            var notValidated = checkAddr.filter(addr => !va.hasOwnProperty(addr));
            if (notValidated.length > 0) {
                // not yet verification
                if (notValidated.length === 1) {
                    ses.verifyEmailIdentity({
                        EmailAddress: notValidated[0]
                    }, function(err, data) {
                        if (err) {
                            console.log(err);
                            reject(getErrRes(403, { "msg": msg.mailInvalid }));
                        } else {
                            reject(getErrRes(403, { "msg": msg.confirm }));
                        }
                    });
                } else {
                    reject(getErrRes(403, { "msg": msg.notAvailable }));
                }
                return;
            }
            var validating = checkAddr.filter(addr => va[addr].VerificationStatus !== 'Success');
            if (validating.length > 0) {
                // verification pending or failed
                reject(getErrRes(403, { "msg": msg.confirming }));
                return;
            }

            var params = {
                Destination: {
                    ToAddresses: toAddr || [],
                    BccAddresses: bccAddr || [],
                    CcAddresses: ccAddr || []
                },
                Message: {
                    Body: {
                        Text: {
                            Charset: "UTF-8",
                            Data: payload.content
                        }
                    },
                    Subject: {
                        Charset: "UTF-8",
                        Data: payload.title
                    }
                },
                Source: fromAddr
            };
            // console.log(params)
            ses.sendEmail(params, function(err, data) {
                if (err) console.log(err, err.stack); // an error occurred
                else     console.log(data);           // successful response
                resolve(0);
            });
        })
    });
}


module.exports.sendValidMail = sendValidMail;

function verify2fa_g (event, context, callback) {
    var bd = (typeof event.body === 'string') ? JSON.parse(event.body) : event.body
    if (!bd || !bd.username || !bd.token || !bd.totp) {
        context.succeed(getErrRes(401, { "msg": msg.verifyfail }));
        return;
    }
    var sql = 'SELECT totp_secret from g_user where username=' + mysqlQuery.formatParam(bd.username);
    mysqlQuery.getGlobalQueryResult(sql).then((result) => {
        if (!result || result.length === 0) {
            console.log('error or no result:');
            context.succeed(getErrRes(401, { "msg": msg.verifyfail }));
            return;
        }
        jwt.verify(bd.token, process.env.jwt_secret, function (error, decodedToken) {
            if (verifyToken(result[0].totp_secret, bd.totp)) {
                decodedToken.authorized = true;
                var token = jwt.sign(decodedToken, process.env.jwt_secret, {});
                context.succeed(getRes(200, { "token": token }));
                return;
            } else {
                context.succeed(getErrRes(401, { "msg": msg.verifyfail }));
                return;
            }
        });
    });
}

function verify2fa_c (event, context, callback) {
    var bd = (typeof event.body === 'string') ? JSON.parse(event.body) : event.body
    if (!bd || !bd.username || !bd.token || !bd.totp) {
        context.succeed(getErrRes(401, { "msg": msg.verifyfail }));
        return;
    }
    var sql = 'SELECT totp_secret from user where username=' + mysqlQuery.formatParam(bd.username);
    mysqlQuery.getCustomQueryResult(sql).then((result) => {
        if (!result || result.length === 0) {
            console.log('error or no result:');
            context.succeed(getErrRes(401, { "msg": msg.verifyfail }));
            return;
        }
        jwt.verify(bd.token, process.env.jwt_secret, function (error, decodedToken) {
            if (verifyToken(result[0].totp_secret, bd.totp)) {
                decodedToken.authorized = true;
                var token = jwt.sign(decodedToken, process.env.jwt_secret, {});
                context.succeed(getRes(200, { "token": token }));
                return;
            } else {
                context.succeed(getErrRes(401, { "msg": msg.verifyfail }));
                return;
            }
        });
    });
}

module.exports.validateToken_c = (event, context, callback) => {
    console.log(event);
    var ht = event.authorizationToken;
    if (!ht) {
        context.fail("Missing authorization header");
    }
    var token = ht.split(" ");
    if (token.length != 2) {
        context.fail("Malformed bearer token");
    }

    jwt.verify(token[1], process.env.jwt_secret, function (error, decodedToken) {
        if (error) {
            context.fail("Invalid authorization token");
            return;
        }
        if (decodedToken.authorized) {
            callback(null, generatePolicy('user', 'Allow', event.methodArn));
        } else {
            context.fail("Unauthorized");   // Return a 401 Unauthorized response
        }
    });
};

// Help function to generate an IAM policy
var generatePolicy = function (principalId, effect, resource) {
    return {
        principalId : principalId,
        context : {
            "stringKey": "stringval",
            "numberKey": 123,
            "booleanKey": true
        },
        policyDocument : (effect && resource) ? {
            Version : '2012-10-17',
            Statement: [
                {
                    Action : 'execute-api:Invoke',
                    Effect : effect,
                    Resource : '*'
                }
            ]
        } : undefined
    };
}

function resetPassword (event, context, callback, isGlobal) {
    var bd = (typeof event.body === 'string') ? JSON.parse(event.body) : event.body
    if (!bd || !bd.username) {
        context.succeed(getErrRes(400, { "msg": 'bad request' }));
        return;
    }

    var sql = 'SELECT username from' +
        (isGlobal ? ' g_user' : ' user') + ' where username=' + mysqlQuery.formatParam(bd.username);

    var handleResult = (result) => {
        if (!result || result.length == 0) {
            context.succeed(getErrRes(400, {"msg": 'ユーザ"' + bd.username + '"は登録されていません。管理者にご連絡ください。'}));
            return;
        }
        var newPwd = Math.random().toString(36).substr(2, 8);
        var payload = {
            content: "リセット後のパスワードは:" + newPwd + '\r\nです。',
            title: "パスワードリセットお知らせ"
        }
        sendValidMail(bd.username, [bd.username], [], [], payload)
        .then(() => {

            var resetPwd = "update " + (isGlobal ? " g_user" : " user") +
                " set password='" + Bcrypt.hashSync(newPwd) + "' where username='" + bd.username + "'";
            if (isGlobal) {
                mysqlQuery.getGlobalQueryResult(resetPwd).then(() => {
                    context.succeed(getRes(200, 'ok'));
                });
            } else {
                mysqlQuery.getCustomQueryResult(resetPwd).then(() => {
                    context.succeed(getRes(200, 'ok'));
                });
            }
        }).catch((err) => {
            context.succeed(err);
        })
    }
    if (isGlobal) {
        mysqlQuery.getGlobalQueryResult(sql).then(handleResult);
    } else {
        mysqlQuery.getCustomQueryResult(sql).then(handleResult);
    }
}

function updateSetting (event, context, callback, isGlobal) {
    var bd = (typeof event.body === 'string') ? JSON.parse(event.body) : event.body
    if (!bd || !bd.username || !bd.password_old) {
        context.succeed(getErrRes(400, {"msg": 'bad request'}));
        return;
    }

    var sql = 'SELECT password from ' +
        (isGlobal ? ' g_user' : ' user') + ' where username=' + mysqlQuery.formatParam(bd.username);
    var handleResult = (result) => {
        if (!result || result.length === 0) {
            console.log('error or no result:');
            context.succeed(getErrRes(401, {"msg": msg.authfail}));
            return;
        }

        Bcrypt.compare(bd.password_old, result[0].password, function (error, ok) {
            if (error || !ok) {
                context.succeed(getErrRes(401, {"msg": msg.authfail}));
                return;
            }

            var sqlU = "update " + (isGlobal ? "g_user" : "user") + " set " +
                ( bd.password_new ? " password='" + Bcrypt.hashSync(bd.password_new) + "', " : '' )+
                " is2fa=" + (bd.hasOwnProperty("is2fa") && bd.is2fa == 1 ? 1 : 0) +
                " where username='" + bd.username + "'";
            if (isGlobal) {
                mysqlQuery.globalQuery(sqlU, context);
            } else {
                mysqlQuery.customQuery(sqlU, context);
            }
        })

    }

    if (isGlobal) {
        mysqlQuery.getGlobalQueryResult(sql).then(handleResult);
    } else {
        mysqlQuery.getCustomQueryResult(sql).then(handleResult);
    }

}

var isBanned = function(blackListInfo) {
    if (!blackListInfo || !blackListInfo.latest_times) {
        return false;
    }
    var arrayTime = blackListInfo.latest_times.split(',');
    const now = new Date().valueOf();
    return arrayTime.filter(tm => parseInt(tm) > now - BAN_RULE.time_span).length >= BAN_RULE.max_failure;
};

var addBlackListRecord = function (ip, blackListInfo) {
    var ban = blackListInfo || {
        total_failure: 0,
        latest_times: ''
    };
    ban.total_failure += 1;
    var arrayTime = ban.latest_times.split(',');
    const now = new Date().valueOf();
    arrayTime.push(now);
    var stored_time = arrayTime.join(',');
    if (stored_time.length > BAN_RULE.max_byte_stored) {
        stored_time = stored_time.substr(stored_time.length - BAN_RULE.max_byte_stored);
    }
    const sql = `insert into black_list (endpoint, total_failure, latest_times) 
    values ('${ip}', 1, '${now}') 
    on DUPLICATE KEY UPDATE total_failure=${ban.total_failure}, latest_times='${stored_time}'`;

    return mysqlQuery.getGlobalQueryResult(sql);
}

var getBlackListByIp = function (ip) {
    const sql = `select total_failure, latest_times from black_list where endpoint=` + mysqlQuery.formatParam(ip);
    return mysqlQuery.getGlobalQueryResult(sql);
}

exports.auth = function (event, context, callback) {
    var proc = event.queryStringParameters.proc;
    if (!proc) {
        respUtil.resp400Plain(context, 'bad request');
    }

    switch(proc) {
        case 'auth_c':
            authenticate(event, context, callback);
            break;
        case 'v2fa_g':
            verify2fa_g(event, context, callback);
            break;
        case 'v2fa_c':
            verify2fa_c(event, context, callback);
            break;
        case 'reset_g':
            resetPassword(event, context, callback, true);
            break;
        case 'reset_c':
            resetPassword(event, context, callback, false);
            break;
        case 'setting_g':
            updateSetting(event, context, callback, true);
            break;
        case 'setting_c':
            updateSetting(event, context, callback, false);
            break;
        default:
            respUtil.resp400Plain(context, 'bad request');
            break;
    }
}
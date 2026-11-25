const ses = require('../lib/ses-util');
var mysqlQuery = require('../lib/mysql-query');
var respUtil = require('../lib/resp-util');
var authUtil = require('../lib/auth-util');

exports.getCompareSettingInfos = async function (event, context, callback) {
    const tokenInfo = await authUtil.getInfoInToken(event);
    if (tokenInfo) {
        let sql = 'select * from compareSetting where id = 1';
        mysqlQuery.customQuery(sql, context);
    } else {
        respUtil.resp400(context, 'system error');
    }
}

exports.postCompareSettingInfos = async function (event, context, callback) {
    const tokenInfo = await authUtil.getInfoInToken(event);
    if (tokenInfo) {
        var info = (typeof event.body === 'string') ? JSON.parse(event.body) : event.body;
        // From mail が認証済みか判断
        if (info.identityMail){
            let vi = await ses.getIVA(info.identityMail);
            if (!vi[info.identityMail]) {
                // 認証メールを発送
                await ses.verifyEmailAddress(info.identityMail);
            }
        }
        // DBを更新する
        let updateSql = `update compareSetting set 
                        identityMail = ?, 
                        emp_subject = ?, 
                        emp_body = ?, 
                        manager_subject = ?, 
                        manager_body = ?, 
                        OutCam_off = ?, 
                        lev1Min = ?, 
                        lev1Max = ?, 
                        lev2Min = ?, 
                        lev2Max = ?, 
                        lev3Min = ?, 
                        lev3Max = ?, 
                        lev4Min = ?, 
                        lev4Max = ?, 
                        lev5Min = ?, 
                        lev5Max = ?,
                        beforSec = ?,
                        afterSec = ?,
                        compareLev = ? 
                        where id = 1 `;
        updateSql = mysqlQuery.formatSql(updateSql,info.identityMail,info.emp_subject,info.emp_body,info.manager_subject,info.manager_body,info.OutCam_off ? '1' : null,info.lev1Min,info.lev1Max,info.lev2Min,info.lev2Max,info.lev3Min,info.lev3Max,info.lev4Min,info.lev4Max,info.lev5Min,info.lev5Max,info.beforSec,info.afterSec,info.compareLev.id ? info.compareLev.id : info.compareLev);
        await mysqlQuery.getGlobalQueryResult(updateSql);
        respUtil.resp200(context, []);
    } else {
        respUtil.resp400(context, 'system error');
    }
}

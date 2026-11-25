var mysqlQuery = require('../lib/mysql-query')
var auth = require('../auth-handler')
var _ = require('lodash')
var moment = require('moment')
var authUtil = require('../lib/auth-util')
var respUtil = require('../lib/resp-util')

/**
 * time span calculation is min-to-max (min enter ~ max exit)
 *  maximum possible present time
 *    最初の入-最後の出の間は対象
 */
exports.getStatus = function (event, context, callback) {
    authUtil.getInfoInToken(event).then((tokenInfo) => {
        if (!event.queryStringParameters || 
            !event.queryStringParameters.id) {
            respUtil.resp400Plain(context, "bad request");
            return;
        }
        var prjId = event.queryStringParameters.prj_id;
        var locId = event.queryStringParameters.id; // ロケーションID
        var corpId = event.queryStringParameters.corp_id; // 会社ID
        var corpName = event.queryStringParameters.corp_name; // 会社名
        var depName = event.queryStringParameters.dep_name;
        var empId = event.queryStringParameters.emp_id; // 作業員コード
        var remarks = event.queryStringParameters.remarks; // 社員番号
        var empName  = event.queryStringParameters.emp_name; // 作業員名
        var groupId = event.queryStringParameters.group_id; // グループID
        var status = event.queryStringParameters.status ? event.queryStringParameters.status : 0; // 状態 0:すべて、1:在、2:不在
        var nowDate = new Date();
        var preDate = new Date();
        preDate.setHours(4, 0, 0);
        var afterDate = new Date();
        afterDate.setDate(nowDate.getDate() + 1);
        afterDate.setHours(4, 0, 0);
        if (nowDate < preDate) {
            // ４時以前の場合
            afterDate = preDate;
            preDate.setDate(nowDate.getDate() - 1);
        }
        var beginTime = event.queryStringParameters.begin_time ? event.queryStringParameters.begin_time : moment(preDate).format("YYYY-MM-DD HH:mm:ss"); // 開始日時
        var endTime = event.queryStringParameters.end_time ? event.queryStringParameters.end_time : moment(afterDate).format("YYYY-MM-DD HH:mm:ss"); // 終了日時
        // 未入場者表示フラグ、0:非表示、1:表示
        var disp_flg = event.queryStringParameters.disp_flg ? event.queryStringParameters.disp_flg : 0;
        var whereStr = ``;
        if (prjId) {
            whereStr += ` AND cr.pj_id = '${prjId}' `;
        }
        if (corpId) {
            whereStr += ` AND cr.corp_id = '${corpId}' `;
        }
        if (corpName) {
            whereStr += ` AND ( cr.corp_name like '%${corpName}%' OR cr.corp_name_en like '%${corpName}%') `;
        }
        if (depName) {
            whereStr += ` AND ( cr.dep_name like '%${depName}%' OR cr.dep_name_en like '%${depName}%') `;
        }
        if (empId) {
            whereStr += ` AND cr.emp_id = '${empId}' `;
        }
        if (remarks) {
            whereStr += ` AND cr.remarks = '${remarks}' `;
        }
        if (empName) {
            whereStr += ` AND (cr.emp_name like '%${empName}%' or cr.emp_name_en like '%${empName}%') `;
        }
        if (groupId) {
            whereStr += ` AND (cr.job_type = '${groupId}' or cr.job_type_en = '${groupId}') `;
        }
        const checkRes = authUtil.checkValid(tokenInfo);
        if (!checkRes) {
            respUtil.resp200(context, []);
            return;
        } else if (checkRes == 1) {
            whereStr += ' and ' + authUtil.getLimitCondition(tokenInfo, 'cr.pj_id', 'cr.loc_id', 'cr.job_type', 'cr.corp_name');
        }
        var sql= `
            SELECT distinct
                resAll.emp_id as emp_id,
                date_format(cr.time,'%Y/%m/%d %T') as timestamp,
                resAll.earliest_in,
                resAll.latest_in,
                resAll.latest_out,
                resAll.earliest_rec,
                resAll.latest_rec,
                cr.remarks as remarks,
                cr.emp_name,
                cr.emp_name_en,
                cr.job_type as group_name,
                cr.job_type_en as group_name_en,
                cr.corp_name as corp_name,
                cr.corp_name_en as corp_name_en,
                cr.loc_name as loc_name,
                cr.color_bg,
                cr.color_fg,
                cr.kbn,
                cr.id,
                cr.corp_id,
                cr.cam_id
            FROM
                (
                SELECT
                    res.emp_id as emp_id,
                    res.loc_id as loc_id,
                    max(res.earliest_in) as earliest_in,
                    max(res.latest_in) as latest_in,
                    max(res.latest_out) as latest_out,
                    max(latest_time) as latest_time,
                    max(earliest_rec) as earliest_rec,
                    max(latest_rec) as latest_rec
                FROM 
                    (
                    SELECT
                        cr.emp_id as emp_id, 
                        cr.loc_id as loc_id,
                        min(cr.time) as earliest_in, 
                        max(cr.time) as latest_in, 
                        '' as latest_out,
                        max(cr.time) as latest_time,
                        '' as earliest_rec,
                        '' as latest_rec
                    FROM
                        captured_record as cr 
                    WHERE
                        ${locId != '-1' ? ('cr.loc_id = ' + locId + ' AND') : ''}
                        cr.time BETWEEN '${beginTime}' AND '${endTime}' AND
                        cr.kbn = '0' ${whereStr}
                    GROUP BY cr.emp_id
                    UNION ALL
                    SELECT
                        cr.emp_id as emp_id, 
                        cr.loc_id as loc_id,
                        '' as earliest_in,
                        '' as latest_in,
                        max(cr.time) as latest_out,
                        max(cr.time) as latest_time,
                        '' as earliest_rec,
                        '' as latest_rec
                    FROM
                        captured_record as cr
                    WHERE
                        ${locId != '-1' ? ('cr.loc_id = ' + locId + ' AND') : ''}
                        cr.time BETWEEN '${beginTime}' AND '${endTime}' AND 
                        cr.kbn='1' ${whereStr}
                    GROUP BY cr.emp_id
                    UNION ALL
                    SELECT
                        cr.emp_id as emp_id, 
                        cr.loc_id as loc_id,
                        '' as earliest_in,
                        '' as latest_in,
                        '' as latest_out,
                        max(cr.time) as latest_time,
                        min(cr.time) as earliest_rec,
                        max(cr.time) as latest_rec
                    FROM
                        captured_record as cr
                    WHERE
                        ${locId != '-1' ? ('cr.loc_id = ' + locId + ' AND') : ''}
                        cr.time BETWEEN '${beginTime}' AND '${endTime}' AND 
                        cr.kbn='5' ${whereStr}
                    GROUP BY cr.emp_id
                    ) res
                GROUP BY res.emp_id
                ) resAll
            LEFT JOIN
                captured_record as cr
            ON
                resAll.emp_id = cr.emp_id AND
                resAll.latest_time = cr.time AND
                ${locId != '-1' ? ('cr.loc_id = ' + locId + ' AND') : ''}
                cr.time BETWEEN '${beginTime}' AND '${endTime}'
                ${whereStr}
            ORDER BY cr.emp_id
        `;
        // 最新状態一覧データ格納用（戻り値）
        var resData = [];
        Promise.all([
            mysqlQuery.getCustomQueryResult(sql),
            mysqlQuery.getCustomQueryResult('select id, offset from camera')
        ]).then((res) => {
            const result = res[0];
            const resultCams = res[1];
            const getOffset = (camId) => {
                const foundCam = resultCams.find(item => item.id == camId);
                return foundCam ? foundCam.offset : 0;
            };
            if (!result || result.length === 0) {
                respUtil.resp200(context, resData);
                return;
            }
            var notInEmps = _.remove(result, (item) => {
                return item.id === null;
            });
            result.map((element) => {
                element.remarks = getRemarks(element);
                var indoor_status = calcIndoorTimeStatus(element, getOffset(element.cam_id));
                if (status == '0') {
                    resData.push(element);
                }
                if ((status == "1" && indoor_status == "在") ||
                    (status == "2" && indoor_status == "不在")) {
                    resData.push(element);
                }
            });
            if (disp_flg == 1 && notInEmps && notInEmps.length > 0) {
                var notInEmpIds = [];
                notInEmps.map((element) => {
                    notInEmpIds.push(`'${element.emp_id}'`);
                });
                var gSql = `
                    select
                        emp.id as emp_id,
                        emp.remarks as remarks,
                        emp.name as emp_name,
                        emp.name_en as emp_name_en,
                        emp.corp_name as corp_name,
                        emp.corp_name_en as corp_name_en
                    from
                        employee emp
                    where
                        emp.id in (${notInEmpIds.join(",")})
                `;
                mysqlQuery.getGlobalQueryResult(gSql).then((subRes) => {
                    if (!subRes || subRes.length === 0) {
                        return;
                    }
                    subRes.map((element) => {
                        notInEmps.map((subEle) => {
                            if (element.emp_id == subEle.emp_id) {
                                subEle.remarks = getRemarks(element);
                                subEle.emp_name = element.emp_name;
                                subEle.emp_name_en = element.emp_name_en;
                                subEle.corp_name = element.corp_name;
                                subEle.corp_name_en = element.corp_name_en;
                                subEle.indoor_time = "不明";
                                subEle.indoor_status = "不明";
                                subEle.color_bg = "xFFFFFF";
                                subEle.color_fg = "x000000";
                                resData.push(subEle);
                            }
                        });
                    });
                    respUtil.resp200(context, resData);
                });
            } else {
                respUtil.resp200(context, resData);
            }
        });
    }).catch((err) => {
        respUtil.resp400(context, err);
    });
}

function getRemarks(rec) {
    return rec.remarks ? rec.remarks : (rec.emp_id ? 'CB_' + rec.emp_id : '')
}

function calcIndoorTimeStatus(record, offset) {
    let indoor_time = ''; // 在室時間
    let indoor_status = ''; // 状態
    let startTime = record.earliest_in;
    // 記録がある場合入場とする
    if (record.earliest_rec != '' && (startTime == '' || startTime > record.earliest_rec)) {
        startTime = record.earliest_rec;
    }
    if (startTime == '') {
        // 入場がない場合は未知
        indoor_time = '不明';
        indoor_status = '不在';
    } else {
        // 最後の退場は、最後の入場及び最後の記録以降の場合は、不在になる
        if (record.latest_in <= record.latest_out && record.latest_rec <= record.latest_out) {
            // 不在
            indoor_time = getIndoorTime(record.latest_out, startTime, offset);
            indoor_status = '不在';
        } else {
            // 在室
            indoor_time = getIndoorTime(null, startTime, offset);
            indoor_status = '在';
        }
    }
    record.indoor_time = indoor_time;
    record.indoor_status = indoor_status;
    return indoor_status;
}

exports.postWarning = function (event, context, callback) {
    var data = (typeof event.body === 'string') ? JSON.parse(event.body) : event.body;
    var loginid = data.loginid;
    var payload = {
        content: data.text,
        title: "入退場状況確認メール(従業員モニタリング)"
    };
    var empIds = "";
    if (data.items) {
        data.items.map((item, index) => {
            if (index > 0) {
                empIds += ",";
            }
            empIds += `'${item.emp_id}'`;
        });
    }
    var sql = `select email from employee where id in (${empIds})`;
    mysqlQuery.getGlobalQueryResult(sql).then((result) => {
        var bccAddr = [];
        if (result && result.length > 0) {
            result.map((row) => {
                bccAddr.push(row.email);
            });
        }
        auth.sendValidMail(loginid, [ loginid ], [] , bccAddr, payload)
        .then(() => {
            respUtil.resp200(context, [ { res: 'success' } ]);
        }).catch((err) => {
            respUtil.resp401(context, err);
        });
    });
    
}

exports.getIndoorTime = function (event, context, callback) {
    authUtil.getInfoInToken(event).then((tokenInfo) => {
        if (!event.queryStringParameters || 
            !event.queryStringParameters.id || 
            !event.queryStringParameters || 
            !event.queryStringParameters.begin_time || 
            !event.queryStringParameters.end_time) {
            respUtil.resp400Plain(context, "bad request");
            return;
        }
        var prjId = event.queryStringParameters.prj_id;
        var locId = event.queryStringParameters.id; // ロケーションID
        var corpId = event.queryStringParameters.corp_id; // 会社ID
        var corpName = event.queryStringParameters.corp_name; // 会社名
        var depName = event.queryStringParameters.dep_name;
        var empId = event.queryStringParameters.emp_id; // 作業員コード
        var remarks = event.queryStringParameters.remarks; // 
        var empName  = event.queryStringParameters.emp_name; // 作業員名
        var groupId = event.queryStringParameters.group_id; // グループID
        var beginTime = event.queryStringParameters.begin_time; // 開始日時
        var endTime = event.queryStringParameters.end_time; // 終了日時
        var whereStr = ``;
        if (prjId) {
            whereStr += ` AND cr.pj_id = '${prjId}' `;
        }
        if (corpId) {
            whereStr += ` AND cr.corp_id = '${corpId}' `;
        }
        if (corpName) {
            whereStr += ` AND (cr.corp_name like '%${corpName}%' or cr.corp_name_en like '%${corpName}%')`;
        }
        if (depName) {
            whereStr += ` AND (cr.dep_name = '${depName}' or cr.dep_name_en = '${depName}')`;
        }
        if (empId) {
            whereStr += ` AND cr.emp_id = '${empId}' `;
        }
        if (remarks) {
            whereStr += ` AND cr.remarks = '${remarks}' `;
        }
        if (empName) {
            whereStr += ` AND ( cr.emp_name like '%${empName}%' or cr.emp_name_en like '%${empName}%') `;
        }
        if (groupId) {
            whereStr += ` AND (cr.job_type = '${groupId}' or cr.job_type_en = '${groupId}')`;
        }
        if (locId !== "-1") {
            whereStr += ` AND cr.loc_id = '${locId}' `;
        }
        const checkRes = authUtil.checkValid(tokenInfo);
        if (!checkRes) {
            respUtil.resp200(context, []);
            return;
        } else if (checkRes == 1) {
            whereStr += ' and ' + authUtil.getLimitCondition(tokenInfo, 'cr.pj_id', 'cr.loc_id', 'cr.job_type', 'cr.corp_name');
        }
        var sql = `
            select
                date_format(cr.time,'%Y/%m/%d %T') as time,
                cr.emp_id,
                cr.remarks,
                cr.emp_name,
                cr.emp_name_en,
                cr.corp_name,
                cr.corp_name_en,
                cr.job_type as group_name,
                cr.job_type_en as group_name_en,
                cr.loc_name,
                cr.loc_name_en,
                cr.kbn,
                cr.cam_id
            from
                captured_record cr
            where
                cr.time BETWEEN '${beginTime}' AND '${endTime}'
                ${whereStr}
            order by
                cr.emp_id,
                cr.time
        `;
        var resData = [];
        Promise.all([
            mysqlQuery.getCustomQueryResult(sql),
            mysqlQuery.getCustomQueryResult('select id, offset from camera')
        ])
        .then((res) => {
            const result = res[0];
            const resultCams = res[1];
            const getOffset = (camId) => {
                const foundCam = resultCams.find(item => item.id == camId);
                return foundCam ? foundCam.offset : 0;
            };
            if (!result || result.length === 0) {
                respUtil.resp200(context, resData);
                return;
            }
            var tmpRowData = null;
            var tmpEmpId = '';
            result.map((element) => {
                if (tmpEmpId !== element.emp_id) {
                    tmpEmpId = element.emp_id;
                    if (tmpRowData !== null) {
                        // 最後記録は入場の場合、現在の時間または終了時間で在室時間を計算する
                        if (tmpRowData.in_time !== '不明') {
                            tmpRowData.indoor_time = getIndoorTime(endTime, tmpRowData.in_time, getOffset(element.cam_id));
                            resData.push(tmpRowData);
                        }
                        tmpRowData = null;
                    }
                }
                if (tmpRowData === null) {
                    tmpRowData = {
                        emp_id: element.emp_id,
                        remarks: getRemarks(element),
                        emp_name: element.emp_name,
                        emp_name_en: element.emp_name_en,
                        group_name: element.group_name,
                        group_name_en: element.group_name_en,
                        corp_name: element.corp_name,
                        corp_name_en: element.corp_name_en,
                        loc_name: element.loc_name,
                        loc_name_en: element.loc_name_en,
                        in_time: '不明',
                        out_time: '不明',
                        indoor_time: '不明'
                    };
                    if (element.kbn == '0' || element.kbn == '5') { // 入場
                        tmpRowData.in_time = element.time;
                    } else if (element.kbn == '1') { // 退場
                        // 連続退場の場合、先の記録を無効化処理
                        if (resData.length > 0 && 
                            resData[resData.length - 1].emp_id === tmpRowData.emp_id) {
                            resData[resData.length - 1].out_time = element.time;
                            if (resData[resData.length - 1].in_time !== '不明') {
                                resData[resData.length - 1].indoor_time = Date.parse(element.time) - Date.parse(resData[resData.length - 1].in_time);
                            }
                        } else {
                            // 最初記録は退場の場合、入場不明・時間不明とする
                            tmpRowData.out_time = element.time;
                            resData.push(tmpRowData);
                        }
                        tmpRowData = null;
                    } else {
                        // 異常データ、スキップ
                        tmpRowData = null;
                    }
                } else {
                    if (element.kbn == '0' || element.kbn == '5') { // 入場
                        // 連続入場の場合、後の記録を無効化処理
                    } else if (element.kbn == '1') { // 退場
                        tmpRowData.out_time = element.time;
                        if (tmpRowData.in_time !== '不明') {
                            tmpRowData.indoor_time = getIndoorTime(element.time, tmpRowData.in_time, getOffset(element.cam_id));
                        }
                        resData.push(tmpRowData);
                        tmpRowData = null;
                    }
                }
            });
            if (tmpRowData !== null) {
                // 最後記録は入場の場合、現在の時間または終了時間で在室時間を計算する
                if (tmpRowData.in_time !== '不明') {
                    tmpRowData.indoor_time = getIndoorTime(endTime, tmpRowData.in_time);
                    resData.push(tmpRowData);
                }
            }
            respUtil.resp200(context, resData);
        });
    }).catch((err) => {
        respUtil.resp400(context, err);
    });
}

/**
 * if should using local system time then first add the offset (hour)
 * @param {the end time} endTime 
 * @param {the start time} in_time 
 * @param {the number of locale time zone - Tokyo time zone} offset 
 */
function getIndoorTime(endTime, in_time, offset = 0) {
    let nowDate = new Date();
    nowDate.setTime(nowDate.valueOf() + (offset * 3600000));
    // endTime is null --> use the local system time
    const endDateTime = (!endTime || nowDate < Date.parse(endTime)) ? nowDate : Date.parse(endTime);
    return endDateTime - Date.parse(in_time);
}

// ミリ秒を「〇〇時間〇〇分〇〇秒」に変換
function formatMiliSeconds(value, lang = 'jp') {
    var secondTime = parseInt(value) / 1000;
    var minuteTime = 0;
    var hourTime = 0;
    if (secondTime > 60) {
        minuteTime = parseInt(secondTime / 60);
        secondTime = parseInt(secondTime % 60);
        if(minuteTime > 60) {
            hourTime = parseInt(minuteTime / 60);
            minuteTime = parseInt(minuteTime % 60);
        }
    }
    // 修正：秒を切り捨て

    // var result = "" + parseInt(secondTime) + (lang == 'jp' ? '秒' : 's ');
    // if(minuteTime > 0) {
    //     var result = "" + parseInt(minuteTime) + (lang == 'jp' ? '分' : 'm ');
    // }
    var result = "" + parseInt(minuteTime) + 'min';
    if(hourTime > 0) {
        result = "" + parseInt(hourTime) + 'h ' + result;
    }
    return result;
}
exports.formatMiliSeconds = formatMiliSeconds;

const mysqlQuery = require('../lib/mysql-query');
const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");
const parser = require('../lib/multi-parser');
const authUtil = require('../lib/auth-util');
const respUtil = require('../lib/resp-util');
const s3util = require('../lib/storage-s3');

exports.getOriginJson = function (event, context, callback) {
  var params = event.queryStringParameters;
  var sql = "select date_format(time,'%Y/%m/%d %T') time, cam_ip, cam_id, content, cam_internal_id from origin_post ";
  sql += params.cam_id ? `where cam_id ='${params.cam_id}'` : '';
  mysqlQuery.customQuery(sql, context);
}

exports.getLatestJson = function (event, context, callback) {
  var params = event.queryStringParameters;
  var sql = "select cam_id, date_format(server_time,'%Y/%m/%d %T') server_time, camera_time, cam_ip, cam_inter_id, code, date_format(server_time_notnull,'%Y/%m/%d %T') server_time_notnull, camera_time_notnull, cam_ip_notnull, cam_inter_id_notnull, code_notnull from latest_post ";
  sql += params.cam_id ? `where cam_id ='${params.cam_id}'` : '';
  mysqlQuery.customQuery(sql, context);
}

exports.getHist = function (event, context, callback) {
  authUtil.getInfoInToken(event).then((tokenInfo) => {
    if (event.queryStringParameters) {
      var params = event.queryStringParameters;
      var sql = `SELECT 
        id as cid, remarks as remarks, date_format(time,'%Y/%m/%d %T') as time, 
        emp_id as emp_id,
        emp_name as emp_name, emp_name_en as emp_name_en, 
        job_type as group_name, job_type_en as group_name_en, 
        corp_name as corp, corp_name_en as corp_en,
        loc_name as location, loc_name_en as location_en,
        cam_id , cam_name as camera, cam_name_en as camera_en,
        CASE kbn WHEN 0 THEN '入' WHEN 1 THEN '退' WHEN 2 THEN '給水属性' WHEN 3 THEN '休憩属性' WHEN 5 THEN '記録' END as status ,
        kbn ,img_path as img,
        degree,compare_result,happy
        from captured_record where 1=1 `;
      if (params.prj_id && params.prj_id != '-1') {
        sql += " and pj_id = '" + params.prj_id + "'"
      }
      if (params.location_search && params.location_search != '-1') {
        sql += " and loc_id = '" + params.location_search + "'"
      }
      if (params.corpid) {
        sql += " and corp_id = '" + params.corpid + "'"
      }
      if (params.corpname) {
        sql += " and (corp_name like '%" + params.corpname + "%' or corp_name_en like '%" + params.corpname + "%')"
      }
      if (params.depname) {
        sql += " and (dep_name = '" + params.depname + "' or dep_name_en = '" + params.depname + "')";
      }
      if (params.group_search && params.group_search != "-1") {
        sql += " and (job_type = '" + params.group_search  + "' or job_type_en = '" + params.group_search  + "')";
      }
      if (params.camera_search && params.camera_search != "-1") {
        sql += " and cam_id = '" + params.camera_search  + "'"
      }
      if (params.empid) {
        sql += " and emp_id = '" + params.empid  + "'"
      }
      if (params.remarks) {
        sql += " and remarks = '" + params.remarks  + "'"
      }
      if (params.empname) {
        sql += " and emp_name like '%" + params.empname  + "%'"
      }
      if (params.status_search && params.status_search != "-1") {
        sql += " and kbn = '" + params.status_search  + "'"
      }
      if (params.dateFrom && params.timeFrom) {
        var time = params.dateFrom + " " +params.timeFrom
        sql += " and time >= str_to_date( '" + time  + "','%Y-%m-%d %T')"
      }
      if (params.dateTo && params.timeTo) {
        var time = params.dateTo + " " +params.timeTo
        sql += " and time <= str_to_date( '" + time  + "','%Y-%m-%d %T')"
      }
      const checkRes = authUtil.checkValid(tokenInfo);
      if (!checkRes) {
        respUtil.resp200(context, []);
        return;
      } else if (checkRes == 1) {
        sql += ' and ' + authUtil.getLimitCondition(tokenInfo, 'pj_id', 'loc_id', 'job_type', 'corp_name');
      }

      sql += " order by time desc limit 5000 "
      mysqlQuery.getCustomQueryResult(sql).then((result) => {
        result.forEach(item => {
          if (!item.remarks && item.emp_id) {
            item.remarks = 'CB_' + item.emp_id;
          }
        });
        respUtil.resp200(context, result);
      }).catch((err) => {
        respUtil.resp500(context, err);
      });
    }
  }).catch((err) => {
    respUtil.resp400(context, err);
  });
}

exports.getDownList = function (event, context, callback) {
  authUtil.getInfoInToken(event).then((tokenInfo) => {
    var kbn = event.queryStringParameters.kbn;
    if (kbn == "dropDown") {
      var sqlpro = " select * from (select -1 as id,'全て' as name, 'ALL' as name_en from dual union all  "
            + " select id,name, name_en from project ";
      // if (event.queryStringParameters.limit_prj && event.queryStringParameters.limit_prj != -1) {
      //   sqlpro += " where id in (" + event.queryStringParameters.limit_prj + ") "
      // }
      sqlpro += " ) a order by a.id "

      var sqlloc = " select * from ( SELECT id, name, name_en, project_id from location  "
      // if (event.queryStringParameters.limit_loc && event.queryStringParameters.limit_loc != -1){
      //   sqlloc += " where id in (" + event.queryStringParameters.limit_loc + ") "
      // }
      sqlloc += " union all select '-1' as id,'全て' as name,'ALL' as name_en,null as project_id  from dual ) as a order by CONVERT(a.id, signed) "

      var sqlgrp = `select name, lang from (
        SELECT distinct job_type as name, 'jp' as lang FROM employee 
        union all 
        SELECT distinct job_type_en as name, 'en' as lang FROM employee 
        ) res
        where res.name is not null and res.name != ''`;
      // if (tokenInfo.limit_grp && tokenInfo.limit_grp != -1) {
      //   sqlgrp += " and res.name in (" + mysqlQuery.formatInStr(tokenInfo.limit_grp) + ")";
      // }

      var sqlCorp = `select name, lang from (
        SELECT distinct corp_name as name, 'jp' as lang FROM employee 
        union all 
        SELECT distinct corp_name_en as name, 'en' as lang FROM employee 
        ) res
        where res.name is not null and res.name != ''`;
      // if (tokenInfo.limit_corp && tokenInfo.limit_corp != -1) {
      //   sqlCorp += " where res.name in (" + mysqlQuery.formatInStr(tokenInfo.limit_corp) + ")";
      // }

      var sqlDep = `select name, lang from (
        SELECT distinct dep_name as name, 'jp' as lang FROM employee 
        union all 
        SELECT distinct dep_name_en as name, 'en' as lang FROM employee 
        ) res
        where res.name is not null and res.name != ''`;

      Promise.all([
        mysqlQuery.getCustomQueryResult(sqlpro),
        mysqlQuery.getCustomQueryResult(sqlloc),
        mysqlQuery.getGlobalQueryResult(sqlgrp),
        mysqlQuery.getGlobalQueryResult(sqlCorp),
        mysqlQuery.getGlobalQueryResult(sqlDep)
        ]).then((values) => {
          respUtil.resp200(context, {data: values});
        });
    }
    if (kbn == "empinfo") {
      var sql = " select e.remarks as remarks,e.corp_name as corp_name,e.corp_name_en as corp_name_en, e.id,e.name as name,e.name_en, e.gender as gender,date_format(e.birthdate,'%Y-%m-%d') as birthdate,e.bloodtype,e.bloodtype_sub,  "
          + " CASE e.kenkohoken WHEN 0 THEN '-' WHEN 1 THEN 'O' END as kenkohoken, CASE e.nenkinhoken  WHEN 0 THEN '-' WHEN 1 THEN 'O' END as nenkinhoken, CASE e.koyohoken WHEN 0 THEN '-' WHEN 1 THEN 'O' END as koyohoken,date_format(e.examdate,'%Y/%m/%d') as examdate,certification,phone,email,emergephone,careersysno,greensysno  "
          + " , job_type, job_type_en, dep_name, dep_name_en"
          + " from employee as e where CONCAT(e.id,'') = '" + event.queryStringParameters.emp_id +"'"
      mysqlQuery.getCustomQueryResult(sql).then((result) => {
        result.forEach(item => {
          if (!item.remarks) {
            item.remarks = 'CB_' + event.queryStringParameters.emp_id;
          }
        });
        respUtil.resp200(context, result);
      }).catch((err) => {
        respUtil.resp500(context, err);
      });
    }
    if (kbn == "capedit" && event.queryStringParameters.loc_id) {
      mysqlQuery.globalQuery("select id,name,name_en from employee order by id", context);
    }
  }).catch((err) => {
    respUtil.resp400(context, err);
  });
}

exports.postHist = function (event, context, callback) {
  var editing = (typeof event.body === 'string') ? JSON.parse(event.body) : event.body
  if (!editing.kbn || (!editing.emp_id && editing.emp_id !== 0)) {
    respUtil.resp400Plain("ロケーション・作業者・入場属性が必ず入力してください。");
  } else if (editing){
    var sql = '';
    var time = editing.date + " " +editing.time
    if (editing.cid) {
      sql = " UPDATE captured_record SET "
        + " kbn = '" + editing.kbn.id + "'," 
        + " status = ''," 
        + " time = str_to_date('" + time + "','%Y/%m/%d %T')" 
        + " WHERE id='" + editing.cid + "'";
        mysqlQuery.customQuery(sql, context);
    } else {

      var gsql = getSqlEmpInfo(editing.emp_id);
      var csql = getSqlSettingByLocEmp(editing.loc.id, editing.emp_id);
      
      Promise.all([
        mysqlQuery.getGlobalQueryResult(gsql),
        mysqlQuery.getCustomQueryResult(csql)
        ]).then((values) => {
          var sql = "INSERT INTO captured_record (time,emp_id,remarks,emp_name,emp_name_en,gender,birthdate,"
          + "corp_id,corp_name,corp_name_en,corp_kana,emp_kenko,emp_nenkin,emp_koyo,exam_date,"
          + "corp_kenko,corp_nenkin,corp_koyo,pj_id,pj_name,pj_name_en,loc_id,loc_name,loc_name_en,"
          + "kbn,job_type,job_type_en,dep_name,dep_name_en) "
          + " VALUES (" 
          + "str_to_date('" + time + "','%Y/%m/%d %T'),"
          + formatNotNull(values[0][0].emp_id) +","
          + formatNotNull(values[0][0].remarks ? values[0][0].remarks : ('CB_' + values[0][0].emp_id)) +","
          + formatNotNull(values[0][0].emp_name) +","
          + formatNotNull(values[0][0].emp_name_en) +","
          + formatNotNull(values[0][0].gender) +","
          + formatNotNull(values[0][0].birthdate) +"," 
          + formatNotNull(values[0][0].corp_id) +","
          + formatNotNull(values[0][0].corp_name) +","
          + formatNotNull(values[0][0].corp_name_en) +","
          + formatNotNull(values[0][0].corp_kana) +","
          + formatNotNull(values[0][0].emp_kenko) +","  
          + formatNotNull(values[0][0].emp_nenkin) +"," 
          + formatNotNull(values[0][0].emp_koyo) +"," 
          + formatNotNull(values[0][0].exam_date) +","
          + formatNotNull(values[0][0].corp_kenko) +","
          + formatNotNull(values[0][0].corp_nenkin) +","
          + formatNotNull(values[0][0].corp_koyo) +","
          + (values[1][0] ? formatNotNull(values[1][0].pro_id) : "''") + ","
          + (values[1][0] ? formatNotNull(values[1][0].pro_name) : "''") + ","
          + (values[1][0] ? formatNotNull(values[1][0].pro_name_en) : "''") + ","
          + (values[1][0] ? formatNotNull(values[1][0].loc_id) : "''") + ","
          + (values[1][0] ? formatNotNull(values[1][0].loc_name) : "''") + ","
          + (values[1][0] ? formatNotNull(values[1][0].loc_name_en) : "''") + ","
          + mysqlQuery.formatParam(editing.kbn.id) +","
          + formatNotNull(values[0][0].job_type) + ","
          + formatNotNull(values[0][0].job_type_en) + ","
          + formatNotNull(values[0][0].dep_name) + ","
          + formatNotNull(values[0][0].dep_name_en) + ")";
          mysqlQuery.globalQuery(sql, context);
      });
    }
  }
}

function formatNotNull(str) {
  return mysqlQuery.formatParam((str || str === 0) ? str : "");
}

exports.delHist = function (event, context, callback) {
  if (event.queryStringParameters && event.queryStringParameters.delIds) {
    var sql = "DELETE from captured_record WHERE id in ("+ event.queryStringParameters.delIds +")";
    mysqlQuery.customQuery(sql, context);
  }
}

exports.postHistCam = function (cbIds, camId, time) {
  return new Promise((resolve, reject) => {
    var doneCount = 0;
    // Loop every empid
    for (let i = 0, totalCount = cbIds.length; i < totalCount; i++) {
      const empId = cbIds[i];
      Promise.all([
        mysqlQuery.getGlobalQueryResult(getSqlEmpInfo(empId)),
        mysqlQuery.getCustomQueryResult(getSqlCameraEmpSetting(camId, empId)),
        mysqlQuery.getCustomQueryResult(getSqlLatestStatus(empId)),
        mysqlQuery.getCustomQueryResult(getSqlLatestHist(empId,camId,mysqlQuery.formatParam(time)))
      ]).then((values) => {
        let pass = null
        if (values[3][0] && values[3][0].cnt > 0) {
          reject("this request is passed");
          pass = "1";
        }
        var empInfo = values[0][0];
        var camSetting = values[1][0];
        if (!empInfo || !camSetting) {
          reject("emp or cam not found");
          pass = "1";
        }
        var latestStatus = values[2] && values[2].length > 0 ? values[2][0] : undefined;
        var capture = {
          camera_id: camId          
        }
        // set direction to fit the use_id
        switch (camSetting.use_id) {
          case 1:
          case 2:
            capture.direction = "1";
            break;
          case 0:
          default:
            // depends on emp's latest status
            if (latestStatus && (latestStatus.kbn + '') == (camSetting.kbn1 + '')) {
              capture.direction = "2";
            } else {
              capture.direction = "1";
            }
            break;
        }
        if (!pass) {
          var sql = getSqlCreateHistory(empInfo, camSetting, capture, time);
          Promise.all([
            mysqlQuery.getCustomQueryResult(sql)
          ]).then((resultInsert) => {
            doneCount += 1;
            if (doneCount == totalCount){
              resolve();
            }
          }).catch((errIns) => {
            reject(errIns);
          });
        } 

      }).catch((err) => {
        reject(err);
      });
    }
  });
}

exports.postHistIOS = function (event, context, callback) {
    var capture = (typeof event.body === 'string') ? JSON.parse(event.body) : event.body
    if (!capture.emp_id || !capture.camera_id || !capture.direction){
      respUtil.resp400Plain("作業者ID・カメラID・状態区分が空です。");
    }else if (capture.direction != "1" && capture.direction != "2"){
      respUtil.resp400Plain("状態区分が1また2を設定してください。");
    }
    else {
    var gsql = getSqlEmpInfo(capture.emp_id);
    var csql = getSqlCameraEmpSetting(capture.camera_id, capture.emp_id);
    Promise.all([
      mysqlQuery.getGlobalQueryResult(gsql),
      mysqlQuery.getCustomQueryResult(csql)
    ]).then((values) => {
      if (values[1].length == 0){
        respUtil.resp400Plain("作業者IDまたカメラIDが存在しません。");
      } else{
        var sql = getSqlCreateHistory(values[0][0], values[1][0], capture);
        Promise.all([
          mysqlQuery.getCustomQueryResult(sql)
        ]).then((resultInsert) => {
          var rsql = " select count(emp_id) as cnt from ( SELECT emp_id  FROM captured_record where job_type = '"
              + (values[0][0].job_type ? values[0][0].job_type : "") +"' and kbn in (0,2,3,5) and time >= date_add(now(), interval -24 hour) group by emp_id ) as a "
          mysqlQuery.getCustomQueryResult(rsql).then((resultGroup) => {
            respUtil.resp200(context, { 
              cap_id: resultInsert[1].insertId, 
              cnt: resultGroup[0].cnt
            });
          });
        });
      }
    }
  );
}
}

exports.postImgIOS = async function (event, context, callback) {
  const buffer = parser.parseAndReturnFiles(event)[0];
  const capture =
    typeof event.body === "string" ? JSON.parse(event.body) : event.body;

  if (!capture || !capture.cap_id || !buffer) {
    return respUtil.resp400Plain("履歴IDまたイメージが空です。");
  }

  const secret = (process.env.S3_SECRET || "").split(",");
  const bucket = (process.env.S3_BUCKET || "").split(",");

  const s3Client = new S3Client({
    region: process.env.AWS_REGION || "ap-northeast-1",
  });

  const filename =
    "F_" +
    new Date().getTime() +
    "_" +
    Math.random().toString(36).substr(2, 5);

  try {
    const command = new PutObjectCommand({
      Bucket: bucket[0],
      Key: filename,
      Body: buffer,
    });

    await s3Client.send(command);

    const sql =
      "UPDATE captured_record SET img_path = '" +
      filename +
      "' where id = '" +
      capture.cap_id +
      "'";
    await mysqlQuery.getCustomQueryResult(sql);

    return respUtil.resp200Plain(context, "");
  } catch (err) {
    console.error(err);
    return respUtil.resp400Plain("イメージをサーバへの登録は失敗しました。");
  }
};

function getSqlCreateHistory(empInfo, camSetting, capture, time) {
  return "INSERT INTO captured_record (emp_id,remarks,emp_name,emp_name_en,gender,birthdate,"
    + "corp_id,corp_name,corp_name_en,corp_kana,emp_kenko,emp_nenkin,emp_koyo,exam_date,"
    + "corp_kenko,corp_nenkin,corp_koyo,pj_id,pj_name,pj_name_en,loc_id,loc_name,loc_name_en,cam_id,cam_name,cam_name_en,"
    + "camtype_name,camtype_name_en,status,status_en,kbn,color_bg,color_fg,job_type,job_type_en,dep_name,dep_name_en"
    + (time ? ",time" : "")
    + " ) "
    + " VALUES ("
    + mysqlQuery.formatParam(empInfo ? empInfo.emp_id : "") + ","
    + mysqlQuery.formatParam(empInfo ? (empInfo.remarks ? empInfo.remarks : ('CB_' + empInfo.emp_id)) : "") + ","
    + mysqlQuery.formatParam(empInfo ? empInfo.emp_name : "") + ","
    + mysqlQuery.formatParam(empInfo ? empInfo.emp_name_en : "") + ","
    + mysqlQuery.formatParam(empInfo ? empInfo.gender : "") + ","
    + mysqlQuery.formatParam(empInfo ? empInfo.birthdate : "") + ","
    + mysqlQuery.formatParam(empInfo ? empInfo.corp_id : "") + ","
    + mysqlQuery.formatParam(empInfo ? empInfo.corp_name : "") + ","
    + mysqlQuery.formatParam(empInfo ? empInfo.corp_name_en : "") + ","
    + mysqlQuery.formatParam(empInfo ? empInfo.corp_kana : "") + ","
    + mysqlQuery.formatParam(empInfo ? empInfo.emp_kenko : "") + ","
    + mysqlQuery.formatParam(empInfo ? empInfo.emp_nenkin : "") + ","
    + mysqlQuery.formatParam(empInfo ? empInfo.emp_koyo : "") + ","
    + mysqlQuery.formatParam(empInfo ? empInfo.exam_date : "") + ","
    + mysqlQuery.formatParam(empInfo ? empInfo.corp_kenko : "") + ","
    + mysqlQuery.formatParam(empInfo ? empInfo.corp_nenkin : "") + ","
    + mysqlQuery.formatParam(empInfo ? empInfo.corp_koyo : "") + ","
    + mysqlQuery.formatParam(camSetting.pj_id ? camSetting.pj_id : "") + ","
    + mysqlQuery.formatParam(camSetting.pj_name ? camSetting.pj_name : "") + ","
    + mysqlQuery.formatParam(camSetting.pj_name_en ? camSetting.pj_name_en : "") + ","
    + mysqlQuery.formatParam(camSetting.loc_id ? camSetting.loc_id : "") + ","
    + mysqlQuery.formatParam(camSetting.loc_name ? camSetting.loc_name : "") + ","
    + mysqlQuery.formatParam(camSetting.loc_name_en ? camSetting.loc_name_en : "") + ","
    + mysqlQuery.formatParam(capture.camera_id) + ","
    + mysqlQuery.formatParam(camSetting.cam_name ? camSetting.cam_name : "") + ","
    + mysqlQuery.formatParam(camSetting.cam_name_en ? camSetting.cam_name_en : "") + ","
    + mysqlQuery.formatParam(camSetting.camtype_name ? camSetting.camtype_name : "") + ","
    + mysqlQuery.formatParam(camSetting.camtype_name_en ? camSetting.camtype_name_en : "") + ","
    + mysqlQuery.formatParam(capture.direction == "1" ? camSetting.status_name1 : camSetting.status_name2) + ","
    + mysqlQuery.formatParam(capture.direction == "1" ? camSetting.status_name1_en : camSetting.status_name2_en) + ","
    + mysqlQuery.formatParam(capture.direction == "1" ? camSetting.kbn1 : camSetting.kbn2) + ","
    + mysqlQuery.formatParam(capture.direction == "1" ? camSetting.color_bg1 : camSetting.color_bg2) + ","
    + mysqlQuery.formatParam(capture.direction == "1" ? camSetting.color_fg1 : camSetting.color_fg2) + ","
    + mysqlQuery.formatParam(empInfo.job_type ? empInfo.job_type : "") + ","
    + mysqlQuery.formatParam(empInfo.job_type_en ? empInfo.job_type_en : "") + ","
    + mysqlQuery.formatParam(empInfo.dep_name ? empInfo.dep_name : "") + ","
    + mysqlQuery.formatParam(empInfo.dep_name_en ? empInfo.dep_name_en : "")
    + (time ? ("," + mysqlQuery.formatParam(time)) : "")
    + ")";
}

function getSqlCameraEmpSetting(camera_id, emp_id) {
  var sql = `SELECT 
      ca.id as cam_id,
      ca.name as cam_name,ct.name as camtype_name,
      ca.name_en as cam_name_en,ct.name_en as camtype_name_en,
      ct.use_id as use_id,
      ct.status_name1 as status_name1,ct.status_name2 as status_name2,
      ct.status_name1_en as status_name1_en,ct.status_name2_en as status_name2_en,
      ct.attributes1 as kbn1,ct.attributes2 as kbn2,
      ct.bcolor1 as color_bg1,ct.bcolor2 as color_bg2, ct.color1 as color_fg1,ct.color2 as color_fg2,
      p.id as pj_id,p.name as pj_name,p.name_en as pj_name_en,l.id as loc_id,l.name as loc_name,l.name_en as loc_name_en
    FROM camera as ca left join camera_type as ct ON ca.camera_type_id = ct.id
      left join location as l ON ca.location_id = l.id 
      left join project as p ON l.project_id = p.id 
    WHERE ca.id = '${camera_id}'`;
  return sql;
}

function getSqlEmpInfo(emp_id) {
  var sql = "SELECT e.id as emp_id,e.remarks as remarks,e.name as emp_name,e.name_en as emp_name_en,e.gender,e.birthdate as birthdate,e.kenkohoken as emp_kenko, "
    + "e.nenkinhoken as emp_nenkin,e.koyohoken as emp_koyo,e.examdate as exam_date , e.corp_name as corp_name, e.corp_name_en as corp_name_en,"
    + " '1' as corp_kenko, '1' as corp_nenkin, '1' as corp_koyo, "
    + " e.job_type as job_type, e.job_type_en as job_type_en, "
    + " e.dep_name as dep_name, e.dep_name_en as dep_name_en "
    + " FROM employee as e "
    + " where e.id = '" + emp_id + "'";
  return sql;
}

function getSqlSettingByLocEmp(loc_id, emp_id) {
  return ` SELECT l.id as loc_id, l.name as loc_name,l.name_en as loc_name_en,p.id as pro_id,p.name as pro_name,p.name_en as pro_name_en
    FROM location as l
    left join project as p ON l.project_id = p.id where l.id = '${loc_id}'`;
}

function getSqlLatestStatus(emp_id) {
  return `SELECT kbn FROM captured_record where emp_id = '${emp_id}' order by time desc limit 1`;
}

function getSqlLatestHist(emp_id,cam_id,time){
  let sql = `SELECT count(1) as cnt FROM captured_record where emp_id = '${emp_id}' and cam_id = '${cam_id}' and  time >= timestampadd(SECOND, -60, ${time}) and time <= ${time}`;
  return sql;
}

exports.getImage = function (event, context, callback) {
  const {camId, time} = event.queryStringParameters;
  authUtil.getInfoInToken(event).then((tokenInfo) => {
    if (!tokenInfo || !tokenInfo.authorized){
      respUtil.resp403(context);
    } else {
      mysqlQuery.getCustomQueryResult(`select code,offset from camera where id='${camId}'`).then((camera) => {
        if (camera && camera.length > 0) {
          let changedTime = 0;
          // 時間差を変換
          if (camera[0]['offset']){
            changedTime = new Date(time).valueOf() - (parseInt(camera[0].offset) * 3600000);
          } else {
            changedTime = new Date(time).valueOf();
          }
          
          s3util.getAllImage(camera[0]['code'], changedTime).then((result) => {
            respUtil.resp200(context, result);
          });
        } else {
          respUtil.resp200(context, {});
        }
      })
    }
  });
}

// 5分前～2分前、比較されない履歴抽出
exports.isCompareRecordExist = async function (compare_flg, fromTime, ToTime) {

  // 履歴情報をゲット
  let sql = `select cap.*,cam.code,cam.offset from captured_record cap left join camera as cam ON cap.cam_id = cam.id where FROM_UNIXTIME(UNIX_TIMESTAMP(cap.time) - (cam.offset * 3600)) >= ? and FROM_UNIXTIME(UNIX_TIMESTAMP(cap.time) - (cam.offset * 3600)) <= ? and cap.compare_flg = ? and cap.cam_id is not null`;
  sql = mysqlQuery.formatSql(sql,fromTime,ToTime,compare_flg);
  let capRet = await mysqlQuery.getGlobalQueryResult(sql);
  return capRet;
}

// 顔認証結果を履歴に更新
exports.trainedCap = async function (cap) {
  
  let sql = `update captured_record set compare_result = ?,compare_flg = ?,degree = ?,happy = ? where id = ?`;
  sql = mysqlQuery.formatSql(sql,cap.compare_result,cap.compare_flg,cap.degree,cap.happy,cap.id);
  await mysqlQuery.getGlobalQueryResult(sql);

}

// 履歴の顔認証ステータスを一括更新
exports.UpdateCompare_flgToCap = async function (idList) {
  let sql = `update captured_record set compare_flg = '1' where id in ( ${mysqlQuery.formatInStr(idList.join(','))} )`;
  await mysqlQuery.getGlobalQueryResult(sql);
}
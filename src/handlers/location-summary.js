var jwt = require("jsonwebtoken");
var mysqlQuery = require('../lib/mysql-query')
var authUtil = require('../lib/auth-util')
var respUtil = require('../lib/resp-util')

exports.getSummary = function(event, context, callback) {
  var {dtFrom, dtTo, method, location} = event.queryStringParameters;
  authUtil.getInfoInToken(event).then((tokenInfo) => {
    let sqlCondition = '';
    if (tokenInfo.privilege != 'A') {
      var condLimit = authUtil.getLimitGrpCoCondition(tokenInfo, 'job_type', 'corp_name');
      if (condLimit === undefined) {
        respUtil.resp200(context, []);
        return;
      } else if (condLimit !== null) {
        sqlCondition = sqlCondition + ' and ' + condLimit;
      }    
    }
    if (method === "1") {
      // has stayed
      var sql = `SELECT cr.job_type as grp_id, cr.job_type as grp_name, cr.emp_id as emp_id, 
          max(cr.corp_id) as k_id, max(cr.corp_name) as k_name, 
          max(cr.gender) as e_gender, max(DATEDIFF(CURRENT_DATE, STR_TO_DATE(cr.birthdate, '%Y-%m-%d'))/365) as e_age
        from captured_record as cr
        where cr.loc_id=${location} and cr.time BETWEEN '${dtFrom}' AND '${dtTo}' 
        ${sqlCondition}
        and kbn in ('0', '2', '3', '5') group by cr.job_type, cr.emp_id order by cr.job_type`;
    } else {
      // is staying
      var sql = `select res.group_id as grp_id, 
        res.group_id as grp_name, res.emp_id as emp_id,
        res.corp_id as k_id, res.corp_name as k_name, res.gender as e_gender, res.e_age
      from(
        select group_id, emp_id, max(latest_in) as in_time, max(latest_out) as out_time,
            max(corp_id) as corp_id, max(corp_name) as corp_name, max(gender) as gender, max(e_age) as e_age
          from (
            SELECT
            cr.job_type as group_id, cr.emp_id as emp_id, 
            max(cr.time) as latest_in, '' as latest_out, 
            max(cr.corp_id) as corp_id, max(cr.corp_name) as corp_name, 
            max(cr.gender) as gender, max(DATEDIFF(CURRENT_DATE, STR_TO_DATE(cr.birthdate, '%Y-%m-%d'))/365) as e_age
            from captured_record as cr
            where cr.loc_id=${location}
            and cr.time BETWEEN '${dtFrom}' AND '${dtTo}' 
            ${sqlCondition}
            and cr.kbn in ('0', '2', '3', '5') group by cr.job_type, cr.emp_id
          union all
            SELECT
            cr.job_type as group_id, cr.emp_id as emp_id, 
            '' as latest_in, max(cr.time) as latest_out, 
            max(cr.corp_id) as corp_id, max(cr.corp_name) as corp_name, 
            max(cr.gender) as gender, max(DATEDIFF(CURRENT_DATE, STR_TO_DATE(cr.birthdate, '%Y-%m-%d'))/365) as e_age
            from captured_record as cr
            where cr.loc_id=${location}
            and cr.time BETWEEN '${dtFrom}' AND '${dtTo}' 
            ${sqlCondition}
            and cr.kbn='1' group by cr.job_type, cr.emp_id
          ) summ group by summ.group_id, summ.emp_id
        ) as res 
      where (res.out_time = '' or res.out_time < res.in_time) order by res.group_id`;
    }
    mysqlQuery.getCustomQueryResult(sql).then((lst) => {
      if (!lst || lst.length === 0) {
        respUtil.resp200(context, []);
        return;
      }

      var result = []
      lst.map((item) => {
          var isOld = item.e_age >= 65 ? 1 : 0;
          var isFem = item.e_gender == 2 ? 1 : 0;
          var grpRec = result.filter(grp => grp.id == item.grp_id);
          if (grpRec && grpRec.length > 0) {
              var corpRec = grpRec[0].corpList.filter(corp => corp.id == item.k_id);
              if (corpRec && corpRec.length > 0) {
                  corpRec[0].cnt += 1;
                  corpRec[0].cntOld += isOld;
                  corpRec[0].cntFem += isFem;
              } else {
                  grpRec[0].corpList.push({
                      id: item.k_id,
                      name: item.k_name,
                      cnt: 1,
                      cntOld: isOld,
                      cntFem: isFem
                  })
              }
              grpRec[0].cnt += 1;
              grpRec[0].cntOld += isOld;
              grpRec[0].cntFem += isFem;
          } else {
              result.push({
                  id: item.grp_id,
                  name: item.grp_name,
                  cnt: 1,
                  cntOld: isOld,
                  cntFem: isFem,
                  corpList: [{
                      id: item.k_id,
                      name: item.k_name,
                      cnt: 1,
                      cntOld: isOld,
                      cntFem: isFem
                  }]
              })
          }
      });
      respUtil.resp200(context, result);
    });
  }).catch((err) => {
    respUtil.resp400(context, err);
  });
}

exports.getEmpsByLocation = function(event, context, callback) {
  var sqlEmp = "select e.id, e.name, e.kenkohoken, e.nenkinhoken, e.koyohoken, e.examdate," +
      " e.gender,e.birthdate, '1' as corp_kenkohoken, '1' as corp_nenkinhoken, '1' as corp_koyohoken " +
      " from employee e ";
  mysqlQuery.getGlobalQueryResult(sqlEmp).then((empList) => {
    var result = empList.map(emp => {
      return {
        id: emp.id,
        name: emp.name,
        kenkohoken: emp.kenkohoken,
        nenkinhoken: emp.nenkinhoken,
        koyohoken: emp.koyohoken,
        examdate: emp.examdate,
        gender: emp.gender,
        birthdate: emp.birthdate,
        corp_kenkohoken: emp.corp_kenkohoken,
        corp_nenkinhoken: emp.corp_nenkinhoken,
        corp_koyohoken: emp.corp_koyohoken,
        group_name: emp.job_type
      }
    });
    respUtil.resp200(context, result);
  })
}
exports.getCameraList = function (event, context, callback) {
  var token = event.headers['authorization'] || event.headers['Authorization'];
  jwt.verify(token.split(' ')[1], process.env.jwt_secret, function (error, decodedToken) {
    var sql = "SELECT prj.id as project_id, prj.name as project_name, " +
    " loc.id as location_id, loc.name as location_name, " +
    " cam.id as camera_id, cam.name as camera_name, camt.use_id as use_id, " +
    " camt.status_name1 as status_name1, camt.status_name2 as status_name2, " +
    " camt.bcolor1 as bcolor1, camt.bcolor2 as bcolor2, " +
    " camt.color1 as color1, camt.color2 as color2 " +
    " from project prj, location loc, camera cam, camera_type camt where loc.project_id = prj.id " +
    " and cam.location_id=loc.id and cam.camera_type_id=camt.id";
    if (decodedToken.prjids) {
      sql += ` and prj.id in (${decodedToken.prjids})`;
    }
    mysqlQuery.getCustomQueryResult(sql).then((result) => {
      var prjList = [];
      if (result.length === 0) {
        prjList = [];
      } else {
        result.map((row) => {
          var cam = {
              id: row.camera_id,
              name: row.camera_name,
              use_id: row.use_id,
              status_name1: row.status_name1,
              status_name2: row.status_name2,
              bcolor1: row.bcolor1,
              bcolor2: row.bcolor2,
              color1: row.color1,
              color2: row.color2,
          };
          // find the same prj
          var prj = prjList.find(item => item.id === row.project_id);
          if (prj) {
            var loc = prj.locList.find(item => item.id === row.location_id);
            if (loc) {
              loc.camList.push(cam);
            } else {
              prj.locList.push({
                id: row.location_id,
                name: row.location_name,
                camList: [cam]
              });
            }
          } else {
            // add new prj
            prjList.push({
              id: row.project_id,
              name: row.project_name,
              locList: [
                {
                  id: row.location_id,
                  name: row.location_name,
                  camList: [cam]
                }
              ]
            })
          }
        })
      }
      respUtil.resp200(context, prjList);
    });
  });
  
}

exports.getProjAndLocation = function (event, context, callback) {
  authUtil.getInfoInToken(event).then((tokenInfo) => {
    var limit_loc = tokenInfo.limit_loc,
        limit_prj = tokenInfo.limit_prj,
        condition = '',
        prjs = limit_prj ? limit_prj.split(',') : [];

    if (limit_loc && limit_loc != -1) {
      condition += ` and location.id in (${limit_loc}) `;
    }
    if (limit_prj && limit_prj != -1) {
      condition += ` and project.id in (${limit_prj}) `;
    }

    var sql = `SELECT project.id as project_id, project.name as project_name, 
      project.name_en as project_name_en, location.id, location.name, location.name_en 
      from project, location 
      where location.project_id = project.id ${condition}`;
    mysqlQuery.getCustomQueryResult(sql).then((result) => {
      // the "all" option in front of all
      var allLoc = {
        id: -1,
        name: "全て",
        name_en: "ALL",
        locList: []
      };
      var prjList = [allLoc];
      if (result.length === 0) {
        prjList = [];
      } else {
        result.map((row) => {
          // find the same prj
          var prj = prjList.find(item => item.id === row.project_id);
          var loc = {
            id: row.id,
            name: row.name,
            name_en: row.name_en,
          };
          allLoc.locList.push(loc);
          if (prj) {
            // add to the same prj
            prj.locList.push(loc);
          } else {
            // add new prj
            prjList.push({
              id: row.project_id,
              name: row.project_name,
              name_en: row.project_name_en,
              locList: [loc]
            });
          }
        })
      }
      respUtil.resp200(context, prjList);
    });
  });
}



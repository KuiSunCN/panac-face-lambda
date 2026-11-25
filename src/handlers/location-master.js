var mysqlQuery = require('../lib/mysql-query');
var respUtil = require('../lib/resp-util');
var authUtil = require('../lib/auth-util');

exports.getLoc = function (event, context, callback) {
  authUtil.getInfoInToken(event).then((token) => {
    var sql = `SELECT l.id as id , l.name as name , l.name_en as name_en , 
      p.id as pro_id ,p.name as pro_name, p.name_en as pro_name_en, l.id as ac_id 
      from location as l left join project as p ON l.project_id = p.id `;
    if (token.privilege != 'A') {
      var condLimit = authUtil.getLimitPjLocCondition(token, 'p.id', 'l.id');
      if (condLimit === undefined) {
          respUtil.resp200(context, []);
          return;
      } else if (condLimit !== null) {
          sql = sql + ' where ' + condLimit;
      }    
    }
    sql += ' order by CONVERT(l.id, signed)'
    mysqlQuery.customQuery(sql, context);
  });
}

exports.postLoc = function (event, context, callback) {
  var location = (typeof event.body === 'string') ? JSON.parse(event.body) : event.body
  if (location) {
    const locName = location.name ? location.name : "";
    const locName_en = location.name_en ? location.name_en : "";
    const projId = location.project ? location.project.id : '';
    var sql = '';
    if (location.id) {
      sql = "UPDATE location SET name=" + mysqlQuery.formatParam(locName) + ", name_en=" + mysqlQuery.formatParam(locName_en) + ", project_id=" + mysqlQuery.formatParam(projId) + " WHERE id=" + mysqlQuery.formatParam(location.id);
    } else {
      sql = "INSERT INTO location (name,name_en,project_id) "
        + " VALUES (" + mysqlQuery.formatParam(locName) + "," + mysqlQuery.formatParam(locName_en) + "," + mysqlQuery.formatParam(projId) + ")";
    }
    mysqlQuery.customQuery(sql, context);
  }
}
exports.delLoc = function (event, context, callback) {
  if (event.queryStringParameters && event.queryStringParameters.delIds) {
    var delId = event.queryStringParameters.delIds;
    var sqlLoc = "DELETE from location where id in (" + mysqlQuery.formatInStr(delId) + ")";
    var sqlCam = "DELETE from camera where location_id in (" + mysqlQuery.formatInStr(delId) + ")";
    Promise.all([
      mysqlQuery.getCustomQueryResult(sqlLoc),
      mysqlQuery.getCustomQueryResult(sqlCam)
    ]).then((result) => {
      respUtil.resp200Plain(context, 'ok');
    });
  }
}

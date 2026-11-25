var mysqlQuery = require('../lib/mysql-query')
var respUtil = require('../lib/resp-util')
var authUtil = require('../lib/auth-util')

exports.getproject = function (event, context, callback) {
  authUtil.getInfoInToken(event).then((tokenInfo) => {
    var sql = "SELECT id as id, name as name, name_en as name_en from project where 1=1";
    if (tokenInfo.limit_prj && tokenInfo.limit_prj != -1) {
      sql += " and id in (" + mysqlQuery.formatInStr(tokenInfo.limit_prj) +")"
    } 
    mysqlQuery.customQuery(sql, context);
  });
}

exports.postproject = function (event, context, callback) {
  authUtil.getInfoInToken(event).then((tokenInfo) => {
    if (tokenInfo.limit_prj || tokenInfo.limit_loc) {
      respUtil.resp400Plain(context, 'restricted');
      return;
    }
    var sokatsu = (typeof event.body === 'string') ? JSON.parse(event.body) : event.body
    if (sokatsu) {
      const sokatsuName = sokatsu.name ? sokatsu.name : "";
      const sokatsuName_en = sokatsu.name_en ? sokatsu.name_en : "";
      var sql = '';
      if (sokatsu.id) {
        sql = "UPDATE project SET name=" + mysqlQuery.formatParam(sokatsuName) +
          " ,name_en=" + mysqlQuery.formatParam(sokatsuName_en) +
          " WHERE id=" + mysqlQuery.formatParam(sokatsu.id);
      } else {
        sql = "INSERT INTO project (name,name_en) "
          + " VALUES (" + mysqlQuery.formatParam(sokatsuName) + ',' + mysqlQuery.formatParam(sokatsuName_en) + ")";
      }
      mysqlQuery.customQuery(sql, context);
    }
  });
}

exports.delproject = function (event, context, callback) {
  authUtil.getInfoInToken(event).then((tokenInfo) => {
    if (tokenInfo.limit_prj || tokenInfo.limit_loc) {
      respUtil.resp400Plain(context, 'restricted');
      return;
    }
    if (event.queryStringParameters && event.queryStringParameters.delIds) {
      var delIds = event.queryStringParameters.delIds;
      const sqlSelect = 'select * from location where project_id in (' + mysqlQuery.formatInStr(delIds) + ')';
      mysqlQuery.getCustomQueryResult(sqlSelect).then((result) => {
        const proms = [];
        const sqlPj = "DELETE from project where id in (" + mysqlQuery.formatInStr(delIds) + ")";
        proms.push(mysqlQuery.getCustomQueryResult(sqlPj));
        if (result && result.length > 0) {
          const locIds = result.map(item => item.id).join(',');
          const sqlLoc = "DELETE from location where id in (" + mysqlQuery.formatInStr(locIds) + ")";
          const sqlCam = "DELETE from camera where location_id in (" + mysqlQuery.formatInStr(locIds) + ")";
          proms.push(mysqlQuery.getCustomQueryResult(sqlLoc));
          proms.push(mysqlQuery.getCustomQueryResult(sqlCam));
        }
        Promise.all(proms).then((result) => {
          respUtil.resp200Plain(context, 'ok');
        })
      });
    }
  });
}
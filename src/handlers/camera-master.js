var mysqlQuery = require('../lib/mysql-query');
var authUtil = require('../lib/auth-util');

exports.getCam = function (event, context, callback) {
  authUtil.getInfoInToken(event).then((tokenInfo) => {
    var params = (event.queryStringParameters ? event.queryStringParameters : null)
    var sql = "select c.id as id,c.code as code,c.name as name,c.name_en as name_en,ct.id as type_id,ct.name as type_name, ct.name_en as type_name_en, l.id as loc, c.offset as offset "
          + " from camera as c ,camera_type as ct,location as l "
          + " where c.camera_type_id = ct.id and c.location_id = l.id "
    if (params && params.search_loc ) {
      sql += " and l.id =" + mysqlQuery.formatParam(params.search_loc)
    }
    if (params && params.camType_name) {
      const likeTName = mysqlQuery.formatParam("%" + params.camType_name + "%");
      sql += " and (ct.name like " + likeTName + " or ct.name_en like " + likeTName + ")"
    }
    if (params && params.cam_name) {
      const likeName = mysqlQuery.formatParam("%" + params.cam_name + "%");
      sql += " and (c.name like " + likeName + " or c.name_en like " + likeName + ")"
    }

    if (tokenInfo.privilege != 'A') {
      var condLimit = authUtil.getLimitPjLocCondition(tokenInfo, 'l.project_id', 'l.id');
      if (condLimit === undefined) {
          respUtil.resp200(context, []);
          return;
      } else if (condLimit !== null) {
          sql = sql + ' and ' + condLimit;
      }    
    }
    sql += " order by c.id "
    mysqlQuery.customQuery(sql, context);
  });
}

exports.postCam = function (event, context, callback) {
  var camera = (typeof event.body === 'string') ? JSON.parse(event.body) : event.body

  if (camera) {
    var sql;
    if (camera.id) {
      sql = "UPDATE camera SET name=?, name_en=?, code=?, location_id=?, camera_type_id=?, offset=? WHERE id=?";
      sql = mysqlQuery.formatSql(sql, 
        (camera.name ? camera.name : ''),
        (camera.name_en ? camera.name_en : ''),
        (camera.code ? camera.code : ''),
        (camera.loc ? camera.loc.id : ''),
        (camera.type ? camera.type.id : ''),
        (camera.offset ? camera.offset : ''), camera.id );
    } else {
      sql = "INSERT INTO camera (location_id,code,name,name_en,camera_type_id, offset) VALUES (?, ?, ?, ?, ?, ?)";
      sql = mysqlQuery.formatSql(sql, 
        (camera.loc ? camera.loc.id : ''),
        (camera.code ? camera.code : ''),
        (camera.name ? camera.name : ''),
        (camera.name_en ? camera.name_en : ''),
        (camera.type ? camera.type.id : ''),
        (camera.offset ? camera.offset : ''));
    }
    mysqlQuery.customQuery(sql, context);
  }
}
exports.delCam = function (event, context, callback) {
  if (event.queryStringParameters && event.queryStringParameters.delIds) {
    var delId = event.queryStringParameters.delIds;
    var sql = "DELETE from camera where id in (" + mysqlQuery.formatInStr(delId) + ")";
    mysqlQuery.customQuery(sql, context);
  }
}
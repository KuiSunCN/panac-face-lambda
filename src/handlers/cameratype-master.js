var mysqlQuery = require('../lib/mysql-query')

exports.getCamType = function (event, context, callback) {
  var sql = `select id,name,name_en,use_id,
    CASE use_id 
      WHEN 0 THEN '向きに関わらずスイッチ' 
      WHEN 1 THEN '右向きが状態1左向きが状態2' 
      WHEN 2 THEN '左向きが状態1右向きが状態2' 
    END as use_id_name ,
    status_name1,status_name2,status_name1_en,status_name2_en,
    attributes1 as attr1,
    CASE attributes1 
      WHEN 0 THEN '入' 
      WHEN 1 THEN '退' 
      WHEN 2 THEN '給水属性' 
      WHEN 3 THEN '休憩属性' 
      WHEN 5 THEN '記録' 
    END as attributes1, 
    attributes2 as attr2,
    CASE attributes2 
      WHEN 0 THEN '入' 
      WHEN 1 THEN '退' 
      WHEN 2 THEN '給水属性' 
      WHEN 3 THEN '休憩属性' 
      WHEN 5 THEN '記録' 
    END as attributes2,bcolor1,bcolor2,color1,color2 
    from camera_type order by id `;
  mysqlQuery.customQuery(sql, context);
}

exports.postCamType = function (event, context, callback) {
  var camtype = (typeof event.body === 'string') ? JSON.parse(event.body) : event.body
  if (camtype) {
    var sql = '';
    if (camtype.id) {
      sql = "UPDATE camera_type SET name=?,name_en=?,use_id=?,status_name1=?,status_name1_en=?,status_name2=?,status_name2_en=?,attributes1=?,attributes2=?,bcolor1=?,bcolor2=?,color1=?,color2=? WHERE id=?";
      sql = mysqlQuery.formatSql(sql, (camtype.name ? camtype.name : ''), (camtype.name_en ? camtype.name_en : ''),
        camtype.use_id.id,
        (camtype.status_name1 ? camtype.status_name1 : '') , (camtype.status_name1_en ? camtype.status_name1_en : ''),
        (camtype.status_name2 ? camtype.status_name2 : '') , (camtype.status_name2_en ? camtype.status_name2_en : ''),
        camtype.attributes1.id, camtype.attributes2.id, camtype.bcolor1, camtype.bcolor2, camtype.color1, camtype.color2, camtype.id);
    } else {
      sql = "INSERT INTO camera_type (name,name_en,use_id,status_name1,status_name1_en,status_name2,status_name2_en,attributes1,attributes2,bcolor1,bcolor2,color1,color2) "
        + " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)";
      sql = mysqlQuery.formatSql(sql, (camtype.name ? camtype.name : ''), (camtype.name_en ? camtype.name_en : ''), 
        camtype.use_id.id,
        (camtype.status_name1 ? camtype.status_name1 : '') , (camtype.status_name1_en ? camtype.status_name1_en : ''),
        (camtype.status_name2 ? camtype.status_name2 : '') , (camtype.status_name2_en ? camtype.status_name2_en : ''),
        camtype.attributes1.id, camtype.attributes2.id, camtype.bcolor1, camtype.bcolor2, camtype.color1, camtype.color2);
    }
    mysqlQuery.customQuery(sql, context);
  }
}
exports.delCamType = function (event, context, callback) {
  if (event.queryStringParameters && event.queryStringParameters.delIds) {
    var delId = event.queryStringParameters.delIds;
    var sql = "DELETE from camera_type where id in (" + mysqlQuery.formatInStr(delId) + ")";
    mysqlQuery.customQuery(sql, context);
  }
}
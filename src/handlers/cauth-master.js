var mysqlQuery = require('../lib/mysql-query')
var Bcrypt = require("bcryptjs");

exports.getCAuthMaster = function (event, context, callback) {
  var sql = "SELECT id, plaintext, prjids from client_auth";
  mysqlQuery.customQuery(sql, context);
}

exports.postCAuthMaster = function (event, context, callback) {
  var cauth = (typeof event.body === 'string') ? JSON.parse(event.body) : event.body
  var sql = '';
  var token = Bcrypt.hashSync(cauth.plaintext);
  if (!cauth.id) {
    sql = `insert into client_auth (password, plaintext, prjids) values (?, ?, ?) `;
    sql = mysqlQuery.formatSql(sql, token, cauth.plaintext, cauth.prjids);
  } else {
    sql = `UPDATE client_auth set password=?, plaintext=?, prjids=? where id=?`;
    sql = mysqlQuery.formatSql(sql, token, cauth.plaintext, cauth.prjids, cauth.id);
  }
  mysqlQuery.customQuery(sql, context);
}

exports.delCAuthMaster = function (event, context, callback) {
  if (event.queryStringParameters && event.queryStringParameters.id) {
    var sql = "delete from client_auth where id in(" + mysqlQuery.formatInStr(event.queryStringParameters.id) + ")";
    mysqlQuery.customQuery(sql, context);
  }
}


var mysqlQuery = require('../lib/mysql-query');
var Bcrypt = require("bcryptjs");
var TwoFactor = require('node-2fa');
var respUtil = require('../lib/resp-util');

exports.getUserMaster = function (event, context, callback) {
  var sql = "SELECT username, is2fa, privilege, limit_prj, limit_loc, limit_grp, limit_corp, manager_mail from user order by username";
  mysqlQuery.customQuery(sql, context);
}

exports.postUserMaster = function (event, context, callback) {
  var usr = (typeof event.body === 'string') ? JSON.parse(event.body) : event.body
  if (!usr) {
    respUtil.resp400Plain(context, '');
    return;
  }
  var password = usr.password ? Bcrypt.hashSync(usr.password) : null;
  var passwordSection = password ? ' password=' + mysqlQuery.formatParam(password) + ',' : '';
  var secret = TwoFactor.generateSecret().secret;
  var sql = `insert into user (username,password,is2fa,privilege,limit_prj,limit_loc,limit_grp,totp_secret,limit_corp,manager_mail) ` +
      ` VALUES (?,?,?,?,?,?,?,?,?,?) ` +
      ` ON DUPLICATE KEY UPDATE ${passwordSection} is2fa=?, privilege=?, limit_prj=?, limit_loc=?, limit_grp=?, totp_secret=?, limit_corp=?, manager_mail=? `;
  sql = mysqlQuery.formatSql(sql, usr.username, password, usr.is2fa, usr.privilege, usr.limit_prj, usr.limit_loc, usr.limit_grp, secret, usr.limit_corp, usr.manager_mail ? usr.manager_mail : null,
    usr.is2fa, usr.privilege, usr.limit_prj, usr.limit_loc, usr.limit_grp, secret, usr.limit_corp, usr.manager_mail ? usr.manager_mail : null);
  mysqlQuery.customQuery(sql, context);
}

exports.delGUserMaster = function (event, context, callback) {
    var idCond = event.queryStringParameters.id;
    var sql = "delete from g_user where username in(" + mysqlQuery.formatInStr(idCond) + ")";
    mysqlQuery.globalQuery(sql, context);
}

exports.delUserMaster = function (event, context, callback) {
    var idCond = event.queryStringParameters.id;
    var sql = "delete from user where username in(" + mysqlQuery.formatInStr(idCond) + ")";
    mysqlQuery.customQuery(sql, context);
}

exports.getUserMailAddress = async function () {
  let sql = 'select * from user where privilege = ? and manager_mail = ?';
  sql = mysqlQuery.formatSql(sql,'A','1');
  let userinfo = await mysqlQuery.getGlobalQueryResult(sql);
  return userinfo;
}
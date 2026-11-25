var mysql = require('mysql');
var SqlString = require('sqlstring');
var resp = require('./resp-util');

exports.Max_Sql_Len = 200000;

var singleQuery = function(sql, context) {
  var arrConnStr = process.env.mysql_connstr;
  var pool = mysql.createPool(arrConnStr);

  var returnError = function(context, err) {
    resp.resp400(context, err);
  }

  pool.getConnection(function(err, connection) {
    if (err) {
      console.log(err);
      returnError(context, err);
      return;
    }
    connection.query(sql, '', function (err, results, fields) {
      connection.destroy();
      if (err) {
        console.log(err);
        returnError(context, err);
      } else {
        resp.resp200(context, results);
      }
    });
  });
}

var getQueryResult = function(sql) {
  var arrConnStr = process.env.mysql_connstr;
  return new Promise((resolve, reject) => {
    var pool = mysql.createPool(arrConnStr);
    pool.getConnection(function(err, connection) {
      if (err) {
        console.log(err);
        reject(null);
      }
      connection.query(sql, '', function (err, results, fields) {
        connection.destroy();
        if (err) {
          console.log(err);
          reject(null);
        } else {
          resolve(results);
        }
      });
    });
  })
}

exports.globalQuery = function(sql, context) {
  singleQuery(sql, context)
}
exports.customQuery = function(sql, context) {
  singleQuery(sql, context)
}

exports.getGlobalQueryResult = function(sql) {
  return getQueryResult(sql)
}

function nextQuery(arrSql) {
  return arrSql.reduce((p, sql) => {
    return p.then(() => getQueryResult(sql));
  }, Promise.resolve());
}

exports.globalQueries = function (sqlArray, context) {
  nextQuery(sqlArray).then(() => {
    resp.resp200(context, 'ok');
  }).catch((err) => {
    console.log(err);
    resp.resp400(context, 'system error');
  });
};

exports.globalQueriesNoReturn = function (sqlArray, context) {
  return nextQuery(sqlArray)
};

exports.getCustomQueryResult = function(sql) {
  return getQueryResult(sql)
}

exports.formatSql = function(pattern, ...params) {
  return SqlString.format(pattern, params);
}

exports.formatParam = function(param) {
  return SqlString.escape(param);
}

exports.formatInStr = function(inStr) {
  if (typeof inStr == 'string') {
    return inStr.split(',').map(str => SqlString.escape(str)).join(',');
  } else {
    return inStr;
  }
}

function execSelfCommit(conn, sql) {
  return new Promise((resolve, reject) => {
    conn.beginTransaction((err) => {
      if (err) {
        reject(err);
        return;
      }
      conn.query(sql, '', function (err, results, fields) {
        if (err) {
          reject(err);
          return;
        }
        conn.commit((err) => {
          if (err) {
            reject(err);
            return;
          }
          resolve(results);
        });
      });
    });
  });
}

function execNext(conn, sqlArray) {
  return new Promise((resolve, reject) => {
    const sql = sqlArray.pop();
    const arrayLeft = sqlArray;
    if (!sql) {
      resolve(1);
    }
    execSelfCommit(conn, sql)
    .then((result) => {
      execNext(conn, arrayLeft).then((arrayLeftThen) => {
        resolve(arrayLeftThen);
      }).catch((err) => {
        reject(err);
      });
    }).catch((err) => {
      reject(err);
    });
  })
}

exports.execAll = function(sqlArray) {
  return new Promise((resolve, reject) => {
    var arrConnStr = process.env.mysql_connstr;
    var pool = mysql.createPool(arrConnStr);
    pool.getConnection(function(err, connection) {
      if (err) {
        reject(err);
      } else {
        execNext(connection, sqlArray).then(() => {
          connection.destroy();
          if (err) {
            reject(err);
          } else {
            resolve(1);
          }
        })
      }
    });
  });
}
var mysql = require('mysql');

var getQueryResult = function(sql, isGlobal) {
  var arrConnStr = process.env.mysql_connstr.split(',');
  return new Promise((resolve, reject) => {
    var pool = mysql.createPool(isGlobal ? arrConnStr[0] : arrConnStr[1]);
    pool.getConnection(function(err, connection) {
      if (err) {
        console.log(err);
        reject(err);
      }
      connection.query(sql, '', function (err, results, fields) {
        connection.destroy();
        if (err) {
          console.log(err);
          reject(err);
        } else {
          resolve(results);
        }
      });
    });
  })
}

exports.query = function(sql, isGlobal) {
  return getQueryResult(sql, isGlobal === 'global')
}

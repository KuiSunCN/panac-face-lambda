// mysql2 に変更
const mysql = require('mysql2');
const SqlString = require('sqlstring');
const resp = require('./resp-util');

exports.Max_Sql_Len = 200000;

// 共通 Pool（毎回作ると無駄なので最適化）
let pool;
function getPool() {
  if (!pool) {
    const arrConnStr = process.env.mysql_connstr.split(',');
    // pool = mysql.createPool({ ...JSON.parse(arrConnStr[0]), waitForConnections: true });
      const url = new URL(arrConnStr[0]);

      pool = mysql.createPool({
        host: url.hostname,
        user: url.username,
        password: url.password,
        database: url.pathname.replace('/', ''),
        port: url.port || 3306,
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0
      });
  }
  return pool;
}

// ----------------------------------------------------
// 単発 Query 実行
// ----------------------------------------------------
const singleQuery = function (sql, context) {
  const pool = getPool();

  const returnError = (context, err) => {
    resp.resp400(context, err);
  };

  pool.getConnection((err, connection) => {
    if (err) {
      console.log(err);
      returnError(context, err);
      return;
    }

    connection.query(sql, (err, results) => {
      connection.release(); // mysql2 は release を使用

      if (err) {
        console.log(err);
        returnError(context, err);
      } else {
        resp.resp200(context, results);
      }
    });
  });
};

// ----------------------------------------------------
// Promise Query
// ----------------------------------------------------
const getQueryResult = function (sql) {
  const pool = getPool();

  return new Promise((resolve, reject) => {
    pool.getConnection((err, connection) => {
      if (err) {
        console.log(err);
        reject(err);
        return;
      }

      connection.query(sql, (err, results) => {
        connection.release();

        if (err) {
          console.log(err);
          reject(err);
        } else {
          resolve(results);
        }
      });
    });
  });
};

exports.globalQuery = (sql, context) => singleQuery(sql, context);
exports.customQuery = (sql, context) => singleQuery(sql, context);
exports.getGlobalQueryResult = (sql) => getQueryResult(sql);
exports.getCustomQueryResult = (sql) => getQueryResult(sql);

// ----------------------------------------------------
// SQL 整形ツール類
// ----------------------------------------------------
exports.formatSql = (pattern, ...params) => {
  return SqlString.format(pattern, params);
};

exports.formatParam = (param) => {
  return SqlString.escape(param);
};

exports.formatInStr = (inStr) => {
  if (typeof inStr === 'string') {
    return inStr.split(',').map(str => SqlString.escape(str)).join(',');
  } else {
    return inStr;
  }
};

// ----------------------------------------------------
// 連続実行トランザクション
// ----------------------------------------------------
function execSelfCommit(conn, sql) {
  return new Promise((resolve, reject) => {
    conn.beginTransaction((err) => {
      if (err) return reject(err);

      conn.query(sql, (err, results) => {
        if (err) return reject(err);

        conn.commit((err) => {
          if (err) return reject(err);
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

    if (!sql) return resolve(1);

    execSelfCommit(conn, sql)
      .then(() => {
        execNext(conn, arrayLeft)
          .then(resolve)
          .catch(reject);
      })
      .catch(reject);
  });
}

// ----------------------------------------------------
// 全 SQL を順次実行
// ----------------------------------------------------
exports.execAll = function (sqlArray) {
  const pool = getPool();

  return new Promise((resolve, reject) => {
    pool.getConnection((err, connection) => {
      if (err) {
        reject(err);
        return;
      }

      execNext(connection, sqlArray)
        .then(() => {
          connection.release();
          resolve(1);
        })
        .catch((err) => {
          connection.release();
          reject(err);
        });
    });
  });
};

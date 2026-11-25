const mysqlQuery = require('../lib/mysql-query');
const limit = 1000;

/**
 * 
 * @param {*} field 
 * @param {*} spaceSplitedCond 
 */
function getLikeCondition(field, spaceSplitedCond) {
  const allCondition = [];
  spaceSplitedCond.split(' ').forEach((section) => {
    section.split('　').forEach((phrase) => {
      allCondition.push(field + ' like ' + mysqlQuery.formatParam('%' + phrase + '%'));
    });
  });
  return allCondition.join(' or ');
}

/**
 * 
 * @param {*} tableName 
 * @param {*} keyName 
 * @param {*} fieldNames 
 * @param {*} propertyNames 
 * @param {*} records 
 */
function generateMultiRecSql(tableName, keyName, fieldNames, propertyNames, records) {
  let sql = `INSERT INTO ${tableName} (${fieldNames.join(',')}) VALUES `;
  sql = sql + records.map((rec) => {
    return '(' + propertyNames.map((prop) => mysqlQuery.formatParam(typeof rec[prop] === 'string' ? rec[prop].trim() : rec[prop])).join(',') + ')';
  }).join(',');
  sql = sql + ' on DUPLICATE KEY UPDATE ';
  const whenThens = [];
  fieldNames.forEach((field, index) => {
    if (field === keyName) {
      return;
    }
    const whtn = field + ' = (case ' + keyName + ' ' + records.map((rec) => {
      return 'when ' + mysqlQuery.formatParam(rec[keyName]) +
        ' then ' + mysqlQuery.formatParam(typeof rec[propertyNames[index]] === 'string' ? rec[propertyNames[index]].trim() : rec[propertyNames[index]]);
    }).join(' ') + ' end) ';
    whenThens.push(whtn);
  });
  return sql + whenThens.join(',');
}

/**
 * 
 * @param {*} tableName 
 * @param {*} keyName 
 * @param {*} fieldNames 
 * @param {*} propertyNames 
 * @param {*} records 
 */
function multiInsertUpdate(tableName, keyName, fieldNames, propertyNames, records) {
  const result = [];
  while (records.length > limit) {
    const subArray = records.splice(0, limit);
    result.push(generateMultiRecSql(tableName, keyName, fieldNames, propertyNames, subArray));
  }
  if (records.length > 0) {
    result.push(generateMultiRecSql(tableName, keyName, fieldNames, propertyNames, records));
  }
  return result;
}

/**
 * 
 * @param {*} tableName 
 * @param {*} keyNames 
 * @param {*} fieldNames 
 * @param {*} propertyNames 
 * @param {*} records 
 */
function generateMultiRecSql2Key(tableName, keyNames, fieldNames, propertyNames, records) {
  let sql = `INSERT INTO ${tableName} (${fieldNames.join(',')}) VALUES `;
  sql = sql + records.map((rec) => {
    return '(' + propertyNames.map((prop) => mysqlQuery.formatParam(rec[prop])).join(',') + ')';
  }).join(',');
  sql = sql + ' on DUPLICATE KEY UPDATE ';
  const whenThens = [];
  fieldNames.forEach((field, index) => {
    if (keyNames.indexOf(field) >= 0) {
      return;
    }
    const whtn = field + ' = (case ' + records.map((rec) => {
      return 'when ' + keyNames[0] + '=' + mysqlQuery.formatParam(rec[keyNames[0]]) +
        ' and ' + keyNames[1] + '=' + mysqlQuery.formatParam(rec[keyNames[1]]) +
        ' then ' + mysqlQuery.formatParam(rec[propertyNames[index]]);
    }).join(' ') + ' end) ';
    whenThens.push(whtn);
  });
  return sql + whenThens.join(',');
}

/**
 * 
 * @param {*} tableName 
 * @param {*} keyNames 
 * @param {*} fieldNames 
 * @param {*} propertyNames 
 * @param {*} records 
 */
function multiInsertUpdate2Key(tableName, keyNames, fieldNames, propertyNames, records) {
  const result = [];
  while (records.length > limit) {
    const subArray = records.splice(0, limit);
    result.push(generateMultiRecSql2Key(tableName, keyNames, fieldNames, propertyNames, subArray));
  }
  if (records.length > 0) {
    result.push(generateMultiRecSql2Key(tableName, keyNames, fieldNames, propertyNames, records));
  }
  return result;
}

exports.multiInsertUpdate = multiInsertUpdate;
exports.multiInsertUpdate2Key = multiInsertUpdate2Key;
exports.getLikeCondition = getLikeCondition;

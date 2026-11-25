var mysqlQuery = require('../lib/mysql-query')
var respUtil = require('../lib/resp-util')

exports.getMenuItemsMaster = function (isGlobal, event, context, callback) {
  var {username} = event.queryStringParameters;
  getMenuItemsByUser(username, isGlobal).then((result) => {
    respUtil.resp200(context, result);
  })
}

function getMenuItemsByUser(username, isGlobal) {
  return new Promise((resolve, reject) => {
    var sql = `SELECT m.id, m.type, m.text, m.text_en, m.anchor, m.parent_id FROM menu_items_1 m, ${isGlobal ? 'g_user' : 'user'} u where
    u.username =${mysqlQuery.formatParam(username)} and (INSTR(m.available_levels ,u.privilege) > 0 or m.available_levels = 'All')
    order by m.seq asc;`;
    var callback = (result) => {
      var itemsJson = [];
      var getParentObj = (id) => {
        var arrFound = itemsJson.filter(idFilter => idFilter.id == id);
        return arrFound && arrFound.length > 0 ? arrFound[0] : null;
      }
      result.map((item) => {
        var itemObj = {
          id: item.id,
          type: item.type,
          text: item.text,
          anchor: item.anchor,
          id: item.id,
          text_en: item.text_en
        };
        if (item.parent_id) {
          var parentItem = getParentObj(item.parent_id);
          if (parentItem) {
            parentItem.children = parentItem.children || [];
            parentItem.children.push(itemObj);
          }
        } else {
          itemsJson.push(itemObj);
        }
      });
      resolve(itemsJson);
    };

    if (isGlobal) {
      mysqlQuery.getGlobalQueryResult(sql).then(callback);
    } else {
      mysqlQuery.getCustomQueryResult(sql).then(callback);
    }
  })

}


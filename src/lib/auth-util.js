var jwt = require("jsonwebtoken");

var getInfoInToken = function (event) {
  return new Promise((resolve, reject) => {
    var token = event.headers['authorization'] || event.headers['Authorization'];
    jwt.verify(token.split(' ')[1], process.env.jwt_secret, function (error, decodedToken) {
      if (error) {
        console.log(error);
        reject(error);
      } else {
        resolve(decodedToken);
      }
    })
  });
}

exports.getInfoInToken = getInfoInToken;

exports.isGrpMasterEditable = function(tokenInfo) {
  return !tokenInfo.limit_grp && !tokenInfo.limit_prj && !tokenInfo.limit_loc &&
    (tokenInfo.privilege == 'M' || tokenInfo.privilege == 'A');
}

/**
 * check validation of limit_prj, limit_loc
 * @param {*} tokenInfo 
 * @return {number} check result null: invalid, 1: valid, 2: all
 */
function checkPrjLocValid(tokenInfo) {
  if (!tokenInfo.limit_prj && !tokenInfo.limit_loc) {
    return 0;
  }
  if ((tokenInfo.limit_prj || tokenInfo.limit_prj == 0) && (tokenInfo.limit_loc || tokenInfo.limit_loc == 0)){
    if (tokenInfo.limit_prj == -1 && tokenInfo.limit_loc == -1) {
      return 2;
    }
    return 1;
  }
  return null;
}

/**
 * check validation of limit_grp, limit_corp
 * @param {*} tokenInfo 
 * @return {number} check result null: invalid, 1: valid, 2: all
 */
function checkGrpCorpValid(tokenInfo) {
  if (!tokenInfo.limit_grp && !tokenInfo.limit_corp) {
    return 0;
  }
  if ((tokenInfo.limit_grp || tokenInfo.limit_grp == 0) && (tokenInfo.limit_corp || tokenInfo.limit_corp == 0)) {
    if (tokenInfo.limit_grp == -1 && tokenInfo.limit_corp == -1) {
      return 2;
    }
    return 1;
  }
  return null;
}

exports.checkValid = function (tokenInfo) {
  if (tokenInfo.privilege == 'A') {
    return 2;
  }
  const checkPL = checkPrjLocValid(tokenInfo);
  const checkGC = checkGrpCorpValid(tokenInfo);
  if (checkPL == null || checkGC == null || (checkGC == 0 && checkPL == 0)) {
    return null;
  }
  if (checkPL == 2 || checkGC == 2) {
    return 2;
  }
  return 1;
}

function getLimitPjLocCondition (tokenInfo, fieldPj, fieldLoc) {
  if (tokenInfo.limit_prj || tokenInfo.limit_loc) {
    condP = `${fieldPj}='${tokenInfo.limit_prj}'`;
    condL = `${fieldLoc}='${tokenInfo.limit_loc}'`;
    if (tokenInfo.limit_prj == -1) {
      if (tokenInfo.limit_loc == -1) {
        return null;
      } else {
        return condL;
      }
    } else {
      if (tokenInfo.limit_loc == -1) {
        return condP;
      } else {
        return `${condP} and ${condL}`;
      }
    }
  } else {
    return undefined;
  }
}

function getLimitGrpCoCondition (tokenInfo, fieldGrp, fieldCorp) {
  if (tokenInfo.limit_grp || tokenInfo.limit_corp) {
    condG = `(${fieldGrp}='${tokenInfo.limit_grp}' or ${fieldGrp}_en='${tokenInfo.limit_grp}')`;
    condC = `(${fieldCorp}='${tokenInfo.limit_corp}' or ${fieldCorp}_en='${tokenInfo.limit_corp}')`;

    if (tokenInfo.limit_grp == -1) {
      if (tokenInfo.limit_corp == -1) {
        return null;
      } else {
        return condC;
      }
    } else {
      if (tokenInfo.limit_corp == -1) {
        return condG;
      } else {
        return `${condG} and ${condC}`;
      }
    }
  } else {
    return undefined;
  }
}

exports.getLimitGrpCoCondition = getLimitGrpCoCondition;
exports.getLimitPjLocCondition = getLimitPjLocCondition;

exports.getLimitCondition = function (tokenInfo, fieldPj, fieldLoc, fieldGrp, fieldCorp) {
  const cond = [];
  const pjloc = getLimitPjLocCondition(tokenInfo, fieldPj, fieldLoc);
  if (pjloc !== null) {
    if (pjloc) cond.push(pjloc);
  } else {
    return null;
  }
  const grpco = getLimitGrpCoCondition(tokenInfo, fieldGrp, fieldCorp);
  if (grpco !== null) {
    if (grpco) cond.push(grpco);
  } else {
    return null;
  }
  return ' (' + cond.map(item => '(' + item + ')').join(' or ') + ') ';
}

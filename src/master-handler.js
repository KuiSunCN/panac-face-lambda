var emp = require('./handlers/emp-master');
var location = require('./handlers/location-master');
var project = require('./handlers/project-master');
var cauth = require('./handlers/cauth-master');
var usr = require('./handlers/user-master');
var cam = require('./handlers/camera-master');
var camtype = require('./handlers/cameratype-master');
var menuitems = require('./handlers/menuitem-master');
var respUtil = require('./lib/resp-util');
var compareSetting = require('./handlers/compareSetting-master');

var response400 = function (context) {
  respUtil.resp400Plain(context, "bad request");
}

exports.query = function (event, context, callback) {
  var tbl_kbn = event.queryStringParameters.tbl_kbn;
  if (!tbl_kbn) {
    response400(context);
  }

  switch(tbl_kbn) {
    case 'compareSetting':
      compareSetting.getCompareSettingInfos(event, context, callback);
      break;
    case 'emp':
      emp.getEmp(event, context, callback);
      break;
    case 'empCSV':
      emp.getEmpCSV(event, context, callback);
      break;
    case 'empImage':
      emp.getEmpImage(event, context, callback);
      break;
    case 'location':
      location.getLoc(event, context, callback);
      break;
    case 'project':
      project.getproject(event, context, callback);
      break;
    case 'cauth':
      cauth.getCAuthMaster(event, context, callback);
      break;
    case 'user':
      usr.getUserMaster(event, context, callback);
      break;
    case 'camera':
      cam.getCam(event, context, callback);
      break;
    case 'camera_type':
      camtype.getCamType(event, context, callback);
      break;
    case 'menuitems':
      menuitems.getMenuItemsMaster(false, event, context, callback);
      break;
    case 'g_menuitems':
      menuitems.getMenuItemsMaster(true, event, context, callback);
      break;

    default:
      response400(context);
      break;
  }
}

exports.update = function (event, context, callback) {
  var tbl_kbn = event.queryStringParameters.tbl_kbn;
  if (!tbl_kbn) {
    response400(context);
  }

  switch(tbl_kbn) {
    case 'delemp':
      emp.delEmp(event, context, callback);
      break;
    case 'emp':
      emp.postEmp(event, context, callback);
      break;
    case 'empSingle':
      emp.postEmpSingle(event, context, callback);
      break;
    case 'empCSV':
      emp.checkEmpCSV(event, context, callback);
      break;
    case 'location':
      location.postLoc(event, context, callback);
      break;
    case 'project':
      project.postproject(event, context, callback);
      break;
    case 'cauth':
      cauth.postCAuthMaster(event, context, callback);
      break;
    case 'user':
      usr.postUserMaster(event, context, callback);
      break;
    case 'camera':
      cam.postCam(event, context, callback);
      break;
    case 'camera_type':
      camtype.postCamType(event, context, callback);
      break;
    case 'compareSetting':
      compareSetting.postCompareSettingInfos(event, context, callback);
      break;
    default:
      response400(context);
      break;
  }
}

exports.delete = function (event, context, callback) {
  var tbl_kbn = event.queryStringParameters.tbl_kbn;
  if (!tbl_kbn) {
    response400(context);
  }

  switch(tbl_kbn) {
    case 'emp':
      emp.delEmp(event, context, callback);
      break;
    case 'location':
      location.delLoc(event, context, callback);
      break;
    case 'project':
      project.delproject(event, context, callback);
      break;
    case 'cauth':
      cauth.delCAuthMaster(event, context, callback);
      break;
    case 'user':
      usr.delUserMaster(event, context, callback);
      break;
    case 'guser':
      usr.delGUserMaster(event, context, callback);
      break;
    case 'camera':
      cam.delCam(event, context, callback);
      break;
    case 'camera_type':
      camtype.delCamType(event, context, callback);
        break;
    default:
      response400(context);
      break;
  }
}
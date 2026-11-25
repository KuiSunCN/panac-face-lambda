var locationSummary = require('./handlers/location-summary');
var locationIndoor = require('./handlers/location_indoor');
var captureHistory = require('./handlers/capture-history');
var recordsExport = require('./handlers/records-export');
var vrkc201 = require('./handlers/vrkc201-handler');
var respUtil = require('./lib/resp-util')
var img = require('./handlers/upload-img');
var empImg = require('./handlers/upload-empimg');

var response400 = function (context) {
  respUtil.resp400Plain(context, "bad request");
}
exports.postJson = function (event, context, callback) {
  vrkc201.postJson(event, context, callback);
}

exports.upload = function (event, context, callback) {
  img.upload(event, context, callback);
}

exports.uploadEmpimg = function (event, context, callback) {
  var param = event.queryStringParameters;
  if (param && param.info_kbn) {
    empImg.bulkUpload(event, context, callback);
  }else {
    empImg.upload(event, context, callback);
  }
}

exports.iosGetCameraList = function (event, context, callback) {
  locationSummary.getCameraList(event, context, callback);
}

exports.iosGetEmpsByLocation = function (event, context, callback) {
  locationSummary.getEmpsByLocation(event, context, callback);
}

exports.iosGetStatus = function (event, context, callback) {
  locationIndoor.getStatus(event, context, callback);
}

exports.iosPostImgIOS = function (event, context, callback) {
  captureHistory.postImgIOS(event, context, callback);
}

exports.iosPostHistIOS = function (event, context, callback) {
  captureHistory.postHistIOS(event, context, callback);
}

exports.query = function (event, context, callback) {
  var info_kbn = event.queryStringParameters.info_kbn;
  if (!info_kbn) {
    response400(context);
  }

  switch (info_kbn) {
    case 'get-summary':
      locationSummary.getSummary(event, context, callback);
      break;

    case 'get-proj-location':
      locationSummary.getProjAndLocation(event, context, callback);
      break;

    case 'get-indoor-status':
      locationSummary.getStatus(event, context, callback);
      break;

    case 'capture-history-downList':
      captureHistory.getDownList(event, context, callback);
      break;

    case 'latest-status':
      locationIndoor.getStatus(event, context, callback);
      break;

    case 'capture-history':
      captureHistory.getHist(event, context, callback);
      break;

    case 'capture-history-img':
      captureHistory.getImage(event, context, callback);
      break;

    case 'indoor-time':
      locationIndoor.getIndoorTime(event, context, callback);
      break;

    case 'get-rec-employee':
      recordsExport.getRecByEmployee(event, context, callback);
      break;

    case 'get-rec-all':
      recordsExport.getAllCSV(event, context, callback);
      break;

    case 'get-rec-zip':
      recordsExport.getAllZipFile(event, context, callback);
      break;

    case 'get-origin-json':
      captureHistory.getOriginJson(event, context, callback);
      break;

    case 'get-latest-json':
      captureHistory.getLatestJson(event, context, callback);
      break;

    default:
      response400(context);
      break;
  }
}

exports.update = function (event, context, callback) {
  var info_kbn = event.queryStringParameters.info_kbn;
  if (!info_kbn) {
    response400(context);
  }

  switch (info_kbn) {
    case 'send-warning':
      locationIndoor.postWarning(event, context, callback);
      break;

    case 'capture-history':
      captureHistory.postHist(event, context, callback);
      break;

    default:
      response400(context);
      break;
  }
}

exports.delete = function (event, context, callback) {
  var info_kbn = event.queryStringParameters.info_kbn;
  if (!info_kbn) {
    response400(context);
  }

  switch (info_kbn) {
    case 'capture-history':
      captureHistory.delHist(event, context, callback);
      break;

    default:
      response400(context);
      break;
  }
}
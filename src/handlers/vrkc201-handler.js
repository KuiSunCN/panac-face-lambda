var mysqlQuery = require('../lib/mysql-query');
var captureHistory = require('./capture-history');
var respUtil = require('../lib/resp-util')

exports.postJson = function (event, context, callback) {
    var jsonData = undefined;
    var stringData = '';

    if (typeof event.body === 'string') {
        console.log(`string body: ${event.body}`);
        try {
            jsonData = JSON.parse(event.body);
            stringData = JSON.stringify(jsonData);
        } catch (e) {
            console.log('string body parse failed. use event.body');
            stringData = event.body;
        }
    } else {
        stringData = JSON.stringify(event.body);
        console.log(`json body: ${stringData}`)
        jsonData = event.body;
    }
    var orginJsonData = {};
    for (const key in jsonData) {
        if (jsonData.hasOwnProperty(key)) {
            if (key != "ip") {
                orginJsonData[key] = jsonData[key]
            }
        }
    }
    var orginStringData = JSON.stringify(orginJsonData);
    console.log(`origin(except ip): ${orginStringData}`)

    var cam_code = event.pathParameters && event.pathParameters.id ? event.pathParameters.id : '';
    var dateUTC = jsonData.date * 1000 || new Date().valueOf();
    var deviceTime = new Date();
    deviceTime.setTime(dateUTC);

    var codeArray;
    if (jsonData.code && typeof jsonData.code.sort == 'function') {
        codeArray = jsonData.code.map(item => item.id).sort();
    } else if (jsonData.workerIds && typeof jsonData.workerIds.sort == 'function') {
        codeArray = jsonData.workerIds.sort();
    } 
    else if (jsonData.id && typeof jsonData.id.sort == 'function') {
        codeArray = jsonData.id.sort();
    }
    else {
        // parse the string before "ip" added (number inside ip)
        var regexMatch = /.*workerIds\D+([\d,"']+).*/.exec(orginStringData);
        if (regexMatch && regexMatch.length > 1) {
            codeArray = regexMatch[1].split('\"').join('').split('\'').join('').split(',').sort();
        }
    }
    codeArray = (codeArray || []).reduce((numCode, item) => {
        if (Number.isInteger(parseInt(item))) {
            // turn to string array
            numCode.push(item + '');
        }
        return numCode;
    }, []);

    if (codeArray.length == 0) {
        respUtil.resp200(context, {"exit": "no cbid posted"});
        return;
    }

    mysqlQuery.getCustomQueryResult(`select id, offset from camera where code = '${cam_code}'`)
    .then((result) => {
        if (!result || result.length == 0) {
            respUtil.resp200(context, {"err": "camera not found."});
            return;
        }
        var cam_pkid = result[0]['id'];
        console.log(`codeArray:${codeArray}`);

        if (result[0].offset) {
            deviceTime.setTime(deviceTime.valueOf() + (parseInt(result[0].offset) * 3600000));
        }

        captureHistory.postHistCam(codeArray, cam_pkid, deviceTime)
        .then((resUpdate) => {
            respUtil.resp200(context, {"ok": "ok"});
        }).catch((err) => {
            console.log(err);
            respUtil.resp200(context, {"err": err});
        })
    }).catch((err) => {
        console.log(err);
        respUtil.resp200(context, {"err": err});
    });
}
const AWS = require('aws-sdk');
const secret = process.env.S3_SECRET.split(',');
const bucket = process.env.S3_BUCKET.split(',');
var respUtil = require('../lib/resp-util');

function sendImage (filename, buf) {
    return new Promise((resolve, reject) => {
        const s3 = new AWS.S3({
            region: 'ap-northeast-1',
            accessKeyId: secret[0],
            secretAccessKey: secret[1],
        });
        s3.upload({
            Bucket: bucket[2],
            Key: filename,
            Body: buf,
            ACL: 'public-read'
        }).send((err, data) => {
            if (err) {
                reject(err);
            } else {
                resolve(data);
            }
        });
    });
}

function getS3Key (camId, shootTime = Math.round(new Date().valueOf() / 1000)) {
    return `cam_${camId}_time_${shootTime}.jpg`;
}

/*
* カメラ画像をS3の一時バケットに保存
*/
exports.upload = function (event, context, callback) {
    var camId = null;
    var time = null;
    for(let i in event.headers){
        if(i == "X-Camera-ID" || i == "x-camera-id"){
            camId = event.headers[i];
        }else if (i == "X-Shooting-Time" || i == "x-shooting-time"){
            time = event.headers[i];
        }
    }
    console.log("camId:", camId);
    console.log("time:", time);
    if (!camId) {
        console.log("x-camera-id is null");
        respUtil.resp200(context, {"err": "x-camera-id is null"});
    }
    let requestBody = Buffer.from(event.body, 'base64')
    const key = getS3Key(camId, time);
    console.log(`${new Date()} [done] Image ${key} ${requestBody.length} byte`);
    sendImage(key, requestBody).then((result) => {
        console.log('Upload success');
        respUtil.resp200(context, {"ok": "ok"});
    }).catch((err) => {
        console.log(`${new Date()} [err] Image ${key} `);
        console.log(err);
        respUtil.resp200(context, {"err": err});
    });
  }
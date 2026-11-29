const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");
const bucket = process.env.S3_BUCKET.split(',');
var respUtil = require('../lib/resp-util');

const s3Client = new S3Client({
  region: "ap-northeast-1",
});

async function sendImage(filename, buf) {
  const command = new PutObjectCommand({
    Bucket: bucket[2],
    Key: filename,
    Body: buf,
  });

  return await s3Client.send(command);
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
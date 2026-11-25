var mysqlQuery = require('../lib/mysql-query');
const AWS = require('aws-sdk');
const secret = process.env.S3_SECRET.split(',');
const bucket = process.env.S3_BUCKET.split(',');
// const s3handlerFordynamoDB = require('./s3-handlerFordynamoDB');
var respUtil = require('../lib/resp-util');
const s3 = new AWS.S3({
    region: 'ap-northeast-1',
    accessKeyId: secret[0],
    secretAccessKey: secret[1],
});
function sendImage (filename, buf) {
    return new Promise((resolve, reject) => {
        s3.upload({
            Bucket: bucket[3],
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

function getS3Key (s3path, shootTime = Math.round(new Date().valueOf())) {
    return `${s3path}/${shootTime}.jpg`;
}

/*
* 顔認証比較用画像を一括S3に保存
*/
exports.bulkUpload = async function (event, context, callback) {
    var resResult = [];
    try{
        var reqData = (typeof event.body === 'string') ? JSON.parse(event.body) : event.body;
        for (i in reqData) {
            let result = {}
            let file = reqData[i].file;
            console.log("fileName:", file.fileName);

            let remarks = file.fileName.split(".")[0];
            result.remarks = remarks;
            let s3path = 'employeePhoto/' + remarks;
            // DB情報取得
            let sql1 = `select * from employee where remarks = ? `;
            sql1 = mysqlQuery.formatSql(sql1,remarks);
            let upResult = await mysqlQuery.getGlobalQueryResult(sql1);
            // DBに存在した場合、登録
            if (upResult.length > 0) {
                // 既存画像取得
                let oldimgs = await getTranImageObject(s3path);
                let requestBody = Buffer.from(file.src.split(",")[1], 'base64');
                let key = getS3Key(s3path);
                console.log(`${new Date()} [done] Image ${key} ${requestBody.length} byte`);
                // 新しく画像をS3に登録
                await sendImage(key, requestBody); 
                //既存画像削除
                for (n in oldimgs) {
                    await deleteObject(oldimgs[n]);
                }
                //ステータス更新
                let updateSql = `update employee set training_flg = '1' where remarks = ? `;
                updateSql = mysqlQuery.formatSql(updateSql,remarks);
                await mysqlQuery.getGlobalQueryResult(updateSql);
                result.upload = "成功";
            }else {
                result.upload = "失敗";
            }
            resResult.push(result);
        }
        console.log('Upload success');
        respUtil.resp200(context, resResult);
    }catch(err){
        console.log(`${new Date()} [err] Image ${key} `);
        console.log(err);
        respUtil.resp200(context, resResult);
    }
}

/*
* 顔認証比較用画像をS3に保存
*/
exports.upload = async function (event, context, callback) {
    try{
        var reqData = (typeof event.body === 'string') ? JSON.parse(event.body) : event.body;
        console.log("empId:", reqData.id);
        console.log("remarks:", reqData.remarks);
        if (reqData.id === null) {
            console.log("empId is null");
            respUtil.resp200(context, {"err": "empId is null"});
        }
        if (!reqData.remarks) {
            reqData.remarks = 'CB_' + reqData.id
        }
        // let tokenInfo = await s3handlerFordynamoDB.getUserInfo(event);
        let s3path = 'employeePhoto/' + reqData.remarks;
        // 既存画像取得
        let oldimgs = await getTranImageObject(s3path);
        let requestBody = Buffer.from(reqData.uploadedImage.split(",")[1], 'base64');
        const key = getS3Key(s3path);
        console.log(`${new Date()} [done] Image ${key} ${requestBody.length} byte`);
        // 新しく画像をS3に登録
        await sendImage(key, requestBody); 
        //既存画像削除
        for (i in oldimgs) {
            await deleteObject(oldimgs[i]);
        }
        //ステータス更新
        let updateSql = `update employee set training_flg = '1' where id = ? `;
        updateSql = mysqlQuery.formatSql(updateSql,reqData.id);
        await mysqlQuery.getGlobalQueryResult(updateSql);
        console.log('Upload success');
        respUtil.resp200(context, {"ok": "ok"});
    }catch(err){
        console.log(`${new Date()} [err] Image ${key} `);
        console.log(err);
        respUtil.resp400(context, {"err": err});
    }
}

/**
 * 学習画像取得
 * @param {*} s3path 
 */
async function getTranImageObject (s3path) {
    return new Promise((resolve, reject) => {
      s3.listObjects({
        Bucket: bucket[3], 
        Prefix: `${s3path}/`
      }).promise().then((data) => {
        const newKeys = data.Contents.map(item => item.Key)
        resolve(newKeys);
      }).catch(() => {
        resolve(null);
      });
    });
}
  
/**
 * 学習画像から古い画像を削除
 * @param {*} key 
 */
function deleteObject (key){
    return s3.deleteObject({
      Bucket: bucket[3],
      Key: key
    }).promise();
}
  
const AWS = require('aws-sdk');
const mysqlQuery = require('./lib/mysql-query');

const secret = process.env.S3_SECRET.split(',');
const bucket = process.env.S3_BUCKET.split(',');
const MAX_EXIST_SECOND = 60;
const MAX_OFFSET_SECOND = 10;
const ASYNC_NUMBER = 10;

const s3 = new AWS.S3({
  region: 'ap-northeast-1',
  accessKeyId: secret[0],
  secretAccessKey: secret[1],
});

function deleteIfNoneRelative(key) {
  if (!key) {
    return Promise.resolve(true);
  }
  const arr = key.split('.')[0].split('_');
  if (arr.length !== 4) {
    return Promise.resolve(true);
  }
  const unixtimeSec = parseInt(arr[3], 10);
  if (new Date().valueOf() / 1000 - unixtimeSec < MAX_EXIST_SECOND) {
    return Promise.resolve(true);
  }
  return isRelativeRecordExist(arr[1], unixtimeSec - MAX_OFFSET_SECOND, unixtimeSec + MAX_OFFSET_SECOND)
  .then((isRelative) => {
    if (isRelative) {
      console.log(`copied ${key}`);
      return s3.copyObject({
        Bucket: bucket[1], 
        CopySource: `/${bucket[2]}/${key}`, 
        Key: key
      }).promise();
    }
  }).then(() => {
    console.log(`deleted ${key}`);
    return s3.deleteObject({
      Bucket: bucket[2],
      Key: key
    }).promise();
  });
}

function isRelativeRecordExist (camId, unixtimeSecFrom, unixtimeSecTo) {
  return new Promise((resolve, reject) => {
    const sql = `select count(1) cnt from captured_record rc, camera cam
      where UNIX_TIMESTAMP(rc.time) - (cam.offset * 3600) between ${unixtimeSecFrom} and ${unixtimeSecTo} 
      and rc.cam_id=cam.id and cam.code='${camId}'`;
    mysqlQuery.getCustomQueryResult(sql).then((res) => {
      resolve(res && res.length && parseInt(res[0]['cnt']) > 0);
    });
  });
}

var container = [];
var marker;
var started = false;

function getNextChunk() {
  try {
    let params = { Bucket: bucket[2] };
    if (marker) params.Marker = marker;
    s3.listObjects(params).promise().then((response) => {
      const newKeys = response.Contents.map(item => item.Key)
      container = container.concat(newKeys);
      if (!started) {
        processRemains();
        started = true;
      }
      if (response.IsTruncated) {
        marker = response.Contents.slice(-1)[0].Key;
        setTimeout(() => {
          getNextChunk();
        }, 0);
      }
    });
  } catch(error) {
    throw error;
  }
}

function processRemains() {
  return new Promise((resolve, reject) => {
    if (container.length === 0) {
      resolve(true);
      return;
    }
    const batch = container.splice(0, ASYNC_NUMBER);
    setTimeout(() => {
      Promise.all(batch.map(item => deleteIfNoneRelative(item))).then((done) => {
        resolve(processRemains());
      });
    }, 0);
  });
}

exports.process = function (event, context, callback) {
  container = [];
  started = false;
  getNextChunk();
}

exports.maintain = function () {

}

function sizeOf(key, bucket) {
  return s3.headObject({ Key: key, Bucket: bucket })
      .promise()
      .then(res => res.ContentLength);
}

// listAllObjectsFromS3Bucket();
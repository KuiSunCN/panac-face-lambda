const { 
  S3Client, 
  ListObjectsV2Command, 
  DeleteObjectCommand, 
  CopyObjectCommand, 
  HeadObjectCommand 
}  = require('@aws-sdk/client-s3');

const mysqlQuery = require('./lib/mysql-query');

const bucket = process.env.S3_BUCKET.split(',');

const MAX_EXIST_SECOND = 60;
const MAX_OFFSET_SECOND = 10;
const ASYNC_NUMBER = 10;

function getS3Client() {
  return new S3Client({
    region: "ap-northeast-1"
  })
}

function deleteIfNoneRelative(key) {
  if (!key) return Promise.resolve(true);

  const arr = key.split('.')[0].split('_');
  if (arr.length !== 4) return Promise.resolve(true);

  const unixtimeSec = parseInt(arr[3], 10);
  if (Date.now() / 1000 - unixtimeSec < MAX_EXIST_SECOND) return Promise.resolve(true);

  return isRelativeRecordExist(arr[1], unixtimeSec - MAX_OFFSET_SECOND, unixtimeSec + MAX_OFFSET_SECOND)
  .then((isRelative) => {
    if (isRelative) {
      const s3 = getS3Client();
      console.log(`copied ${key}`);
      return s3.send(new CopyObjectCommand({
        Bucket: bucket[1], 
        CopySource: `/${bucket[2]}/${key}`, 
        Key: key
      }));
    }
  })
  .then(() => {
    const s3 = getS3Client();
    console.log(`deleted ${key}`);
    return s3.send(new DeleteObjectCommand({ Bucket: bucket[2], Key: key }));
  });
}

function isRelativeRecordExist(camId, unixtimeSecFrom, unixtimeSecTo) {
  return new Promise((resolve, reject) => {
    const sql = `SELECT count(1) cnt FROM captured_record rc, camera cam
      WHERE rc.time BETWEEN FROM_UNIXTIME(${unixtimeSecFrom}) AND FROM_UNIXTIME(${unixtimeSecTo})
      AND rc.cam_id=cam.id AND cam.code='${camId}'`;

    mysqlQuery.getCustomQueryResult(sql)
      .then(res => resolve(res && res.length && parseInt(res[0]['cnt']) > 0))
      .catch(reject);
  });
}

let container = [];
let marker;
let started = false;

async function getNextChunk() {
  const s3 = getS3Client();

  try {
    const params = {
      Bucket: bucket[2],
      ContinuationToken: marker,
    };

    const response = await s3.send(
      new ListObjectsV2Command(params)
    );

    if (response.Contents) {
      const newKeys = response.Contents.map(item => item.Key);
      container = container.concat(newKeys);
    }

    if (!started) {
      processRemains();
      started = true;
    }

    if (response.IsTruncated) {
      marker = response.NextContinuationToken;
      setImmediate(getNextChunk);
    }

  } catch (err) {
    console.error("S3 list error:", err);
    throw err;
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
      Promise.all(batch.map(item => deleteIfNoneRelative(item)))
        .then(() => resolve(processRemains()))
        .catch(reject);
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

function sizeOf(key, bucketName) {
  const s3 = getS3Client();
  return s3.send(new HeadObjectCommand({ Key: key, Bucket: bucketName }))
    .then(res => res.ContentLength);
}

// listAllObjectsFromS3Bucket();
const AWS = require('aws-sdk');
const secret = process.env.S3_SECRET.split(',');
const bucket = process.env.S3_BUCKET.split(',');
const s3 = new AWS.S3({
  region: 'ap-northeast-1',
  accessKeyId: secret[0],
  secretAccessKey: secret[1],
});

var allCam = {};
var marker;
const MAX_SIZE_PER_CAM = 5000000000;

function getNextChunk() {
  try {
    let params = { Bucket: bucket[1] };
    if (marker) params.Marker = marker;
    s3.listObjects(params).promise().then((response) => {
      response.Contents.forEach((item) => {
        const sections = item.Key.split('.')[0].split('_');
        if (sections.length === 4) {
          allCam[sections[1]] = allCam[sections[1]] || [];
          allCam[sections[1]].push({
            time: sections[3],
            size: item.Size,
            key: item.Key
          });
        }
      });
      if (response.IsTruncated) {
        marker = response.Contents.slice(-1)[0].Key;
        setTimeout(() => {
          getNextChunk();
        }, 0);
      } else {
        // all object has been fetched
        const delPromise = [];
        Object.keys(allCam).forEach((cam) => {
          allCam[cam].sort((a, b) => b.time - a.time);
          let size = 0;
          const delKeys = [];
          allCam[cam].forEach((img) => {
            if (size > MAX_SIZE_PER_CAM) {
              delKeys.push(img.key);
            } else {
              size = size + img.size;
            }
          });
          if(delKeys.length > 0) {
            delPromise.push(deleteKeys(delKeys));
          }
        });
        if (delPromise.length > 0) {
          return Promise.all(delPromise);
        }
      }
    });
  } catch(error) {
    throw error;
  }
}

function deleteKeys(keys) {
  console.log(`files to delete:`);
  console.log(keys);
  return s3.deleteObjects({
    Bucket: bucket[1],
    Delete: {
      Objects: keys.map((item) => {
        return {
          Key: item
        }
      }),
      Quiet: true
    }
  }).promise();
}

exports.process = function () {
  console.log(`Maintain process started. ${new Date()}`);
  console.log(`Delete older file if total size > ${MAX_SIZE_PER_CAM} bytes, per Camera.`);
  getNextChunk();
}

getNextChunk();
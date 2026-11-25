const aws = require('aws-sdk');
const MAX_OFFSET_SECONDS = 10;
const secret = process.env.S3_SECRET.split(',');
const bucket = process.env.S3_BUCKET.split(',');
const s3 = new aws.S3({
  accessKeyId: secret[0],
  secretAccessKey: secret[1]
});

function getS3KeysTemp(camId, unixtime) {
  const timeSec = Math.round(parseInt(unixtime, 10) / 1000);
  const result = [];
  for (let off = timeSec - MAX_OFFSET_SECONDS; off < timeSec + MAX_OFFSET_SECONDS; off++) {
    result.push(`cam_${camId}_time_${off}.jpg`)
  }
  return result;
}

exports.getAllImage = function (camId, time) {
  return new Promise((resolve, reject) => {
    const result = {};
    const keys = getS3KeysTemp(camId, time);
    Promise.all(keys.map(key => getImageObject(key))).then((results) => {
      results.forEach((item) => {
        if (item.time) {
          result[item.time] = item.buffer;
        }
      });
      resolve(result);
    });
  });
}

function getImageObject (key) {
  return new Promise((resolve, reject) => {
    s3.getObject({
      Bucket: bucket[1], 
      Key: key
    }).promise().then((data) => {
      resolve({
        time: key.split('.')[0].split('_')[3],
        buffer: data.Body.toString('base64')
      });
    }).catch(() => {
      resolve({
        time: null
      });
    });
  });
}

exports.saveBuffer = function (filename, buffer) {
  return new Promise((resolve, reject) => {
    s3.upload({
      Bucket: bucket[0],
      Key: filename,
      Body: buffer,
      ACL: 'public-read'
    }).send((err, data) => {
      if (err) {
        reject(err);
      } else {
        resolve(data);
      }
    });
  })
}

exports.getEmpImage = function (id, serverId) {
  return new Promise((resolve, reject) => {
    const result = {};
    listTranImageObject(id, serverId).then((keys) => {
      Promise.all(keys.map(key => getTranImageObject(key))).then((results) => {
        results.forEach((item) => {
          if (item.time) {
            result[item.time] = item.buffer;
          }
        });
        resolve(result);
      });
    });
  });
}

function listTranImageObject (emp_id, folder) {
  return new Promise((resolve, reject) => {
    s3.listObjects({
      Bucket: bucket[3], 
      Prefix: `${folder}/${emp_id}/`
    }).promise().then((data) => {
      const newKeys = data.Contents.map(item => item.Key).filter((name) => name.indexOf(".jpg") > 0 || name.indexOf(".jpeg") > 0 || name.indexOf(".png") > 0 );
      resolve(newKeys);
    }).catch((err) => {
      resolve(null);
    });
  });
}

function getTranImageObject (key) {
  return new Promise((resolve, reject) => {
    s3.getObject({
      Bucket: bucket[3], 
      Key: key
    }).promise().then((data) => {
      resolve({
        time: key.split("/")[2].split(".")[0],
        buffer: data.Body.toString('base64')
      });
    }).catch(() => {
      resolve({
        time: null
      });
    });
  });
}
const { S3Client, 
  GetObjectCommand, 
  PutObjectCommand, 
  DeleteObjectCommand, 
  ListObjectsV2Command } = require('@aws-sdk/client-s3');
const MAX_OFFSET_SECONDS = 10;
const bucket = process.env.S3_BUCKET.split(',');

const s3 = new S3Client({
  region: 'ap-northeast-1'
});

async function streamToBuffer(stream) {
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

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


function getImageObject(key) {
  return new Promise(async (resolve) => {
    try {
      const data = await s3.send(new GetObjectCommand({
        Bucket: bucket[1],
        Key: key,
      }));
      const chunks = [];
      for await (const chunk of data.Body) {
        chunks.push(chunk);
      }
      const buffer = Buffer.concat(chunks);
      resolve({
        time: key.split('.')[0].split('_')[3],
        buffer: buffer.toString('base64'),
      });
    } catch (e) {
      resolve({ time: null });
    }
  });
}


exports.saveBuffer = async function(filename, buffer) {
  return new Promise((resolve, reject) => {
    s3.send(new PutObjectCommand({
      Bucket: bucket[1],
      Key: filename,
      Body: buffer
    }))
    .then(data => resolve(data))
    .catch(err => reject(err));
  });
};

exports.getFaceImg = async function (key) {
  try {
    const data = await s3.send(new GetObjectCommand({
      Bucket: bucket[1],
      Key: key,
    }));
    const buf = await streamToBuffer(data.Body);
    return { buffer: buf.toString('base64') };
  } catch (e) {
    return e;
  }
};


exports.getObject = function (key) {
  return new Promise(async (resolve) => {
    try {
      const data = await s3.send(new GetObjectCommand({
        Bucket: bucket[1],
        Key: key,
      }));
      const chunks = [];
      for await (const chunk of data.Body) {
        chunks.push(chunk);
      }
      resolve(Buffer.concat(chunks));
    } catch (e) {
      resolve(e);
    }
  });
};

exports.delObject = function (key) {
  return new Promise(async (resolve) => {
    try {
      const data = await s3.send(new DeleteObjectCommand({
        Bucket: bucket[1],
        Key: key,
      }));
      resolve(data);
    } catch (e) {
      resolve(e);
    }
  });
};

exports.getObjectList = async function () {
  const allKeys = [];
  let continuationToken = null;
  let isTruncated = true;

  while (isTruncated) {
    const params = {
      Bucket: bucket[1],
      Prefix: 'npy/',
      ContinuationToken: continuationToken,
    };
    const data = await s3.send(new ListObjectsV2Command(params));
    if (data.Contents && data.Contents.length > 0) {
      allKeys.push(...data.Contents.map(obj => obj.Key));
    }
    isTruncated = data.IsTruncated;
    continuationToken = data.NextContinuationToken;
  }

  return allKeys;
};

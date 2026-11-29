const { S3Client, ListObjectsCommand,DeleteObjectsCommand } = require('@aws-sdk/client-s3');
const bucket = process.env.S3_BUCKET.split(',');


var allCam = {};
var marker;
const MAX_SIZE_PER_CAM = 300000000;

function getS3Client() {
  return new S3Client({
    region: "ap-northeast-1"
  })
}

// v3 で .promise() が使えないので、ラッパー関数を作る
function listObjects(params) {
  const s3 = getS3Client();
  return s3.send(new ListObjectsCommand(params));
}

function deleteObjects(params) {
  const s3 = getS3Client();
  return s3.send(new DeleteObjectsCommand(params));
}

function getNextChunk() {
  try {
    let params = { Bucket: bucket[1] };
    if (marker) params.Marker = marker;

    listObjects(params).then((response) => {
      // ──────────────────────────────────────────────
      // 1. オブジェクトを分類
      // ──────────────────────────────────────────────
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

      // next page（続きがある）
      if (response.IsTruncated) {
        marker = response.Contents.slice(-1)[0].Key;

        setTimeout(() => {
          getNextChunk();
        }, 0);
      } else {
        // ──────────────────────────────────────────────
        // 2. 全オブジェクト取得完了 → 削除対象を抽出
        // ──────────────────────────────────────────────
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

          if (delKeys.length > 0) {
            delPromise.push(deleteKeys(delKeys)); 
          }
        });

        // 削除処理をまとめて実行
        if (delPromise.length > 0) {
          return Promise.all(delPromise);
        }
      }
    }).catch((err) => {
      console.error(err);
      throw err;
    });

  } catch (error) {
    throw error;
  }
}

function deleteKeys(keys) {
  console.log(`files to delete:`);
  console.log(keys);
  const params = {
    Bucket: bucket[1],
    Delete: {
      Objects: keys.map((item) => ({ Key: item })),
      Quiet: true
    }
  };

  return deleteObjects(params);
}


exports.process = function () {
  console.log(`Maintain process started. ${new Date()}`);
  console.log(`Delete older file if total size > ${MAX_SIZE_PER_CAM} bytes, per Camera.`);
  getNextChunk();
}

getNextChunk();
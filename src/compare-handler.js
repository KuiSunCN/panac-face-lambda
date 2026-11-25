const AWS = require('aws-sdk');
const capobj = require('./handlers/capture-history');
const emp = require('./handlers/emp-master');
const user = require('./handlers/user-master');
var moment = require('moment');
const secret = process.env.S3_SECRET.split(',');
const bucket = process.env.S3_BUCKET.split(',');
const http = require('http');
var mysqlQuery = require('./lib/mysql-query');
const s3 = new AWS.S3({
  region: 'ap-northeast-1',
  accessKeyId: secret[0],
  secretAccessKey: secret[1],
});

const rekognition = new AWS.Rekognition({
  accessKeyId: secret[0],
  secretAccessKey: secret[1],
  region: "ap-northeast-1"
});

const ses = new AWS.SES({
  accessKeyId: secret[0],
  secretAccessKey: secret[1],
  region: "us-east-1"
});

/**
 * 顔比較
 */
exports.process = async function (event, context, callback) {

  // 5分前～2分前、比較されない履歴抽出
  var unixtimeSecFrom = new Date(moment(new Date()).subtract(5, "minutes").valueOf());
  var unixtimeSecTo =  new Date(moment(new Date()).subtract(2, "minutes").valueOf());
  var capResult = await capobj.isCompareRecordExist("0",unixtimeSecFrom,unixtimeSecTo);

  // compareSetting 情報をゲット
  let sql1 = `select * from compareSetting where id = 1`;
  let settingInfo = await mysqlQuery.getGlobalQueryResult(sql1);

  // 退場カメラ認証しない判断
  if (settingInfo && settingInfo.length > 0){
    if (settingInfo[0].OutCam_off == '1'){
      capResult = capResult.filter((item) => item.kbn != '1');
    }
  }

  var compareFlg = "0";
  // 履歴存在した場合
  if (capResult && capResult.length > 0){
    console.log("capResultCNT:",capResult.length);
    // 履歴ごとに、LOOP
    let capIdList = [];
    for (let i = 0; i < capResult.length; i++){
      let sim = 0;
      let happy = null;
      let cap = capResult[i];
      // 時間差を変換
      let changedTime = 0;
      if (cap.offset){
        changedTime = new Date(cap.time).valueOf() - (parseInt(cap.offset) * 3600000);
      } else {
        changedTime = new Date(cap.time).valueOf();
      }
      // 前4秒,後1秒の画像を存在した場合
      let capImgsName = (await getCapImageObject(cap.code,changedTime,settingInfo[0].beforSec,settingInfo[0].afterSec)).filter((name) => name);
      console.log("capImgsName:",capImgsName);
      // 従業員情報を取得
      let empInfo = await emp.getEmpInfo(cap.emp_id);
      console.log("empInfo:",empInfo);
      // 類似度変換
      let compareLev = await levToSim(settingInfo[0].compareLev,settingInfo[0]);
      console.log("compareLev:",compareLev);
      if (capImgsName.length > 0){
        // 履歴画像をsort
        let sortCapImgs = sortImage(cap.time.valueOf(),capImgsName);
        console.log(sortCapImgs);
        // emp_idによって学習画像取得
        let tranImgsName = await getTranImageObject(cap.emp_id, cap.remarks, 'employeePhoto');
        console.log("tranImgsName:",tranImgsName);
        // 学習画像存在した場合
        if (tranImgsName.length > 0) {
          // 比較を行う
          let comResult = await compareFace(sortCapImgs,tranImgsName,'AWS',compareLev.levMin);
          sim = comResult.sim ? comResult.sim : 0;
          happy = formatHapp(comResult.happy);
          compareFlg = "1";
          console.log("sim:",sim);
          console.log("happy:",happy);
        }
      }
      let levInfo = await levToSim(empInfo.compare_ci ? empInfo.compare_ci : "1",settingInfo[0]);
      console.log("levInfo:",levInfo);
      // 比較を行った場合、メール送信および履歴更新
      if (compareFlg == "1") {
        let compare_result = "1";
        if (empInfo) {
          // 比較NG
          if (sim < levInfo.levMin) {
            compare_result = "9";
            let toEmpAddresses = [];
            let toManagerAddresses = [];
            // 従業員にmail送信要否判断
            if (empInfo.emp_mail === "1"){
              if (empInfo.email && empInfo.email.indexOf("@") > 0){
                toEmpAddresses.push(empInfo.email);
              }
            }
            console.log("toEmpAddresses:",toEmpAddresses);
            // 管理者にmail送信要否判断
            if (empInfo.manager_mail ==="1"){
              let userInfos = await user.getUserMailAddress();
              if (userInfos && userInfos.length > 0){
                for (let m = 0; m < userInfos.length; m++){
                  if (userInfos[m].username.indexOf("@") > 0){
                    toManagerAddresses.push(userInfos[m].username);
                  }
                }
              }
            }
            console.log("toManagerAddresses:",toManagerAddresses);
            // メール内容取得
            let mailInfo = await mailReplace(settingInfo[0],cap);
            console.log("mailInfo:",mailInfo);
            // 従業員へメール送信
            if (toEmpAddresses.length > 0) {
              if (mailInfo.identityMail && mailInfo.emp_subject && mailInfo.emp_body){
                // メール送信
                await sendMail(mailInfo.identityMail,toEmpAddresses,mailInfo.emp_subject,mailInfo.emp_body);
                console.log("sendMail_EMP:","OK");
              }
            }
            // 管理へメール送信
            if (toManagerAddresses.length > 0) {
              if (mailInfo.identityMail && mailInfo.manager_subject && mailInfo.manager_body){
                // メール送信
                await sendMail(mailInfo.identityMail,toManagerAddresses,mailInfo.manager_subject,mailInfo.manager_body);
                console.log("sendMail_MANAGER:","OK");
              }
            }
          }
        }
        // 履歴更新
        capResult[i].compare_result = compare_result;
        capResult[i].compare_flg = "1";
        capResult[i].degree = await simToLev(sim,settingInfo[0]);
        capResult[i].happy = happy;
        await capobj.trainedCap(capResult[i]);
        console.log("UPDATE CAP ID:",capResult[i].id);
      } else {
        // 履歴idを集める
        capIdList.push(capResult[i].id);
        // // 履歴更新
        // capResult[i].compare_result = "0";
        // capResult[i].compare_flg = "1";
        // capResult[i].degree = null
        // capResult[i].happy = null;
        // await capobj.trainedCap(capResult[i]);
        // console.log("UPDATE CAP ID:",capResult[i].id);
      }
    }
    console.log("UPDATE CAP ID:",capIdList);
    await capobj.UpdateCompare_flgToCap(capIdList);
  }
}

// formatHapp
function formatHapp (happyList) {
  let happy = '';
  for (i in happyList) {
    if (happy === '') {
      happy = happyList[i].Type + ':' + Math.round(happyList[i].Confidence);
    } else {
      happy = happy + ',' + happyList[i].Type + ':' + Math.round(happyList[i].Confidence);
    }
  }
  return happy;
}

async function mailReplace(csInfo,cap){
  csInfo.emp_subject = await strReplace(csInfo.emp_subject,cap);
  csInfo.emp_body = await strReplace(csInfo.emp_body,cap);
  csInfo.manager_subject = await strReplace(csInfo.manager_subject,cap);
  csInfo.manager_body = await strReplace(csInfo.manager_body,cap);
  return csInfo;
}

async function strReplace (src,cap){
  let result = src.replace("{emp_name}",cap.emp_name);
  result = result.replace("{time}",moment(cap.time).format('YYYY/MM/DD HH:mm:ss'));
  result = result.replace("{remarks}",cap.remarks);
  return result;
}
/**
 * 顔認証NG、メール送信
 */
async function sendMail(from,to,subject,body){
  return new Promise((resolve, reject) => {
    var params = {
      Destination: {
        BccAddresses: to
      },
      Message: {
          Body: {
              Text: {
                  Charset: "UTF-8",
                  Data: body
              }
          },
          Subject: {
              Charset: "UTF-8",
              Data: subject
          }
      },
      Source: from
    };
    ses.sendEmail(params, function(err, data) {
      if (err) console.log(err, err.stack); 
      else     console.log(data);  
      resolve(0);
    });
  });
}

/**
 * lev から　類似度変換
 * @param {*} lev 
 * @param {*} server 
 */
async function levToSim(lev,settingInfo){
  let levInfos = {};
  switch(lev) {
    case '1':
      levInfos.levMin = settingInfo.lev1Min;
      levInfos.levMax = settingInfo.lev1Max;
      break;
    case '2':
      levInfos.levMin = settingInfo.lev2Min;
      levInfos.levMax = settingInfo.lev2Max;
      break;
    case '3':
      levInfos.levMin = settingInfo.lev3Min;
      levInfos.levMax = settingInfo.lev3Max;
      break;
    case '4':
      levInfos.levMin = settingInfo.lev4Min;
      levInfos.levMax = settingInfo.lev4Max;
      break;
    case '5':
      levInfos.levMin = settingInfo.lev5Min;
      levInfos.levMax = settingInfo.lev5Max;
      break;
    default:
      levInfos.levMin = settingInfo.lev1Min;
      levInfos.levMax = settingInfo.lev1Max;
      break;
  }
  return levInfos;
} 

/**
 * 類似度 から　lev変換
 * @param {*} sim 
 * @param {*} server 
 */
async function simToLev(sim,settingInfo){
  let degree = "0";
  if (sim >= settingInfo.lev1Min &&  sim <= settingInfo.lev1Max) {
    degree = "1";
  } else if (sim >= settingInfo.lev2Min &&  sim <= settingInfo.lev2Max) {
    degree = "2";
  } else if (sim >= settingInfo.lev3Min &&  sim <= settingInfo.lev3Max) {
    degree = "3";
  } else if (sim >= settingInfo.lev4Min &&  sim <= settingInfo.lev4Max) {
    degree = "4";
  } else if (sim >= settingInfo.lev5Min &&  sim <= settingInfo.lev5Max) {
    degree = "5";
  } else {
    degree = "0";
  }
  return degree;
} 

/**
 * 顔比較
 * @param {*} tagetImages //履歴画像
 * @param {*} sourceImages //学習画像
 */
async function compareFace(tagetImages,sourceImages,fac_eng,minSim){
  //if (fac_eng === "AWS"){
  // }else if (fac_eng === "OPEN CV"){
  //   sim = await compareFaceByOPENCV(tagetImages,sourceImages);
  // }
  console.log("function:compareFace");
  return await compareFaceByAWS(tagetImages,sourceImages,fac_eng,minSim);
}
/**
 * 顔比較BYOPENCV
 * @param {*} tagetImages //履歴画像
 * @param {*} sourceImages //学習画像
 */
async function compareFaceByOPENCV(tagetImages,sourceImages){
  let sim = 0;
  let jsonData = {
    "compareBucket": bucket[1],
    "compareKey": "",
    "trainBucket": bucket[3],
    "trainKey":[],
    "access": process.env.S3_SECRET,
  }
  var trainKey=[];
  for (let i = 0; i < sourceImages.length; i++){
    let obj = {};
    obj["name"] = sourceImages[i];
    trainKey.push(obj);
  }
  jsonData.trainKey = trainKey;
  for (let i = 0; i < tagetImages.length; i++){
    jsonData.compareKey = tagetImages[i].key;
    let compareSim = await postJson(JSON.stringify(jsonData),"/compareByOpenCV");
    console.log("compareSim:"+compareSim);
    let cSim = JSON.parse(compareSim);
    if (cSim.sim > sim){
      sim = cSim.sim;
      if (sim > 90) {
        return Math.round(sim);
      }
    }
  }
  return Math.round(sim);
}

/**
 * facialAnalysisサーバと連携
 * @param {*} jsonString 
 * @param {*} path 
 */
async function postJson(jsonString,path) {
  return new Promise((resolve, reject) => {
    const httpPost= {
      protocal: http,
      hostname: process.env.facialAnalysis,
      port: 8089,
      path: path,
      method: 'post',
      headers: {
        'Content-type': 'applation/json',
        'Content-Length': jsonString.length
      }
    };
    const reqSsl = httpPost.protocal.request(httpPost, (response) => {
      let resp = '';
      response.on('data', (d) => {
        resp = resp + d;
      });
      response.on('end', () => {
        resolve(resp);
      });
    });

    reqSsl.on('error', (e) => {
      console.error(e);
    });
    console.log('httpPost:',httpPost);
    reqSsl.write(jsonString);
    reqSsl.end();
  });
}

/**
 * 顔比較BYAWS
 * @param {*} tagetImages //履歴画像
 * @param {*} sourceImages //学習画像
 */
async function compareFaceByAWS(tagetImages,sourceImages,fac_eng,minSim){
  console.log("function:compareFaceByAWS");
  let sim = 0;
  let happy = null;
  let result = {};
  let returnRes = {};
  for (let i = 0; i < tagetImages.length; i++){
    // 比較前、OPENCVで顔を検知
    if (fac_eng === "OPEN CV") {
      //result = await checkFaceByOpenCV(tagetImages[i].key);
      result.ci = '1';
    } else if (fac_eng === "AWS") {
      console.log("fac_eng:" + fac_eng);
      result = await facialAnalysis(tagetImages[i].key);
      happy = result.happy;
    }else {
      result.ci = '1';
    }
    if (result.ci == '1'){
      let compareSim = await faceComparison(sourceImages[0],tagetImages[i].key);
      if (compareSim.sim > sim){
        sim = compareSim.sim;
        if (sim >= minSim) {
          returnRes.sim = Math.round(sim);
          returnRes.happy = happy;
          return returnRes;
        }
      }
    }
  }
  returnRes.sim = Math.round(sim);
  returnRes.happy = happy;
  return returnRes;
}
/**
 * 顔検知ByOPENCV
 * @param {*} capImgsName 
 */
async function checkFaceByOpenCV(capImgsName){
  let jsonData = {
    "bucket": bucket[1],
    "access": process.env.S3_SECRET,
    "result": []
  }
  let obj = {};
  obj.img = capImgsName;
  obj.ci = null;
  jsonData.result.push(obj);
  let res = await postJson(JSON.stringify(jsonData),"/facialAnalysis");
  if (JSON.parse(res).result){
    console.log(JSON.stringify(JSON.parse(res).result));
    return JSON.parse(res).result[0];
  }else{
    return {ci:'0'};
  }
}

function checkFaceByAWS(capImgsName){
  return new Promise((resolve, reject) => {
    Promise.all(capImgsName.map(key => facialAnalysis(key))).then((result) => {
      resolve(result);
    });
  });
}
/**
 * rekognition 顔比較
 * @param {*} tagetImage 
 * @param {*} sourceImage 
 */
function faceComparison(tagetImage,sourceImage){
  console.log("function : faceComparison");
  return new Promise((resolve, reject) => {
    var params = {
      SimilarityThreshold: 0, 
      SourceImage: {
       S3Object: {
        Bucket: bucket[1], 
        Name: sourceImage
       }
      }, 
      TargetImage: {
       S3Object: {
        Bucket: bucket[3], 
        Name: tagetImage
       }
      }
    };
    rekognition.compareFaces(params).promise().then((data) => {
      console.log("function : compareFaces");
      let result = {};
      result.sim = data.FaceMatches[0].Similarity;
      resolve(result);
    }).catch((err) => {
      resolve(err);
    });
  });
}
/**
 * imgをソート
 * @param {*} time
 * @param {*} capImgsName 
 */
function sortImage(time,capImgsName){
  let baseTime = Math.round(parseInt(time, 10) / 1000);
  let sort = [];
  for (let i = 0; i < capImgsName.length; i ++){
    let info = {};
    let imgTime = parseInt(capImgsName[i].split('.')[0].split('_')[3]);
    let mt = Math.abs(baseTime - imgTime);
    info.mt = mt;
    info.key = capImgsName[i];
    sort.push(info);
  }
  return sort.sort(keysort('mt',false));
}

function keysort(key,sortType){
  return function(a,b){
      return sortType ?~~(a[key]<b[key]):~~(a[key]>b[key])
  }
}

/**
 * 顔検知
 * @param {*} capImgsName 
 */
function facialAnalysis (key) {
  console.log("function : facialAnalysis");
  return new Promise((resolve, reject) => {
    var params = {
      Attributes: ["ALL"],
      Image: {
          S3Object: {
              Bucket: bucket[1], 
              Name: key
          }
      }
    };
    rekognition.detectFaces(params).promise().then((data) => {
      console.log("function : detectFaces");
      let result = {};
      let faceD = data.FaceDetails.filter((face) => face.Confidence >= 98);
      result.img = key;
      result.ci = faceD[0] && faceD[0].Confidence ? '1' : '0';
      if (faceD[0] && faceD[0].Emotions) {
        result.happy = faceD[0].Emotions;
      } else{
        result.happy = null;
      }
      resolve(result);
    }).catch((err) => {
      console.log("err :" + err);
      resolve(err);
    });
  });
}

/**
 * 履歴画像取得
 * @param {*} camId 
 * @param {*} unixtime　履歴時間 
 * @param {*} befor 
 * @param {*} after 
 */
function getCapImageObject (camId, unixtime ,befor,after) {
  return new Promise((resolve, reject) => {
    const keys = getS3KeysTemp(camId, unixtime, befor,after);
    Promise.all(keys.map(key => getImageObject(key))).then((results) => {
      resolve(results);
    });
  });
}

/**
 * 履歴画像のファイル名作成
 * @param {*} camId 
 * @param {*} unixtime 履歴時間
 * @param {*} befor 
 * @param {*} after 
 */
function getS3KeysTemp(camId, unixtime, befor,after) {
  const timeSec = Math.round(parseInt(unixtime, 10) / 1000);
  const result = [];
  for (let off = timeSec - befor; off < timeSec + after; off++) {
    result.push(`cam_${camId}_time_${off}.jpg`)
  }
  return result;
}

/**
 * S3から画像ファイル存在か判断
 * @param {*} key 
 */
function getImageObject (key) {
  return new Promise((resolve, reject) => {
    s3.getObject({
      Bucket: bucket[1], 
      Key: key
    }).promise().then((data) => {
      resolve(key);
    }).catch(() => {
      resolve(null);
    });
  });
}

/**
 * 学習画像取得
 * @param {*} camId 
 * @param {*} folder 
 */
async function getTranImageObject (id, remarks, folder) {
  return new Promise((resolve, reject) => {
    s3.listObjects({
      Bucket: bucket[3], 
      Prefix: `${folder}/${remarks != '' && remarks != null ? remarks : 'CB_' + id}/`
    }).promise().then((data) => {
      const newKeys = data.Contents.map(item => item.Key)
      resolve(newKeys);
    }).catch(() => {
      resolve(null);
    });
  });
}
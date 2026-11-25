var mysqlQuery = require('../lib/mysql-query');
var locationIndoor = require('./location_indoor');
var moment = require('moment');
const archiver = require('archiver');
var Writable = require('stream').Writable;
const encoding = require('encoding-japanese');
const iconv = require('iconv-lite');
var authUtil = require('../lib/auth-util');
var respUtil = require('../lib/resp-util');

const allowedClientIP = [
  '113.32.164.138',
  '153.149.105.204',
  '153.149.105.205'
];
const beginOfDayTimeHour = 5;

var getDayDiff = function (dStart, dEnd) {
  var timeDifference = Math.abs(new Date(dStart).getTime() - new Date(dEnd).getTime());
  return Math.ceil(timeDifference / (1000 * 3600 * 24));
}

var getHourDiff = function (dStart, dEnd) {
  var timeDifference = Math.abs(new Date(dStart).getTime() - new Date(dEnd).getTime());
  return Math.ceil(timeDifference / (1000 * 3600));
}

var getOffsetTime = function (t, boundary) {
  if (!t) return '-'; 
  const dBoundary = new Date(`2018-01-01T${boundary}Z`);
  var hours = t.getHours();
  const min = t.getMinutes();
  const sec = t.getSeconds();
  const dT = new Date(`2018-01-01T${to2ByteStr(hours)}:${to2ByteStr(min)}:${to2ByteStr(sec)}Z`);
  if (dBoundary > dT) {
    hours += 24;
  }
  return `${to2ByteStr(hours)}:${to2ByteStr(min)}:${to2ByteStr(sec)}`;
}

var to2ByteStr = function (n) {
  return (n < 10 ? '0' : '') + n;
}

var selectRecords = function(params, lang, context, tokenInfo = {}) {
  return new Promise((resolve, reject) => {
    var {dtFrom, dtTo, location, corp, group, emp_id, remarks, emp_name, dep, prj_id} = params;
    var sql = `SELECT cr1.emp_id , cr1.emp_name, cr1.emp_name_en, cr1.remarks, cr1.corp_name, cr1.corp_name_en
      , floor(TIMESTAMPDIFF(SECOND, ${mysqlQuery.formatParam(dtFrom)}, cr1.time) / 24 / 3600) days
      , cr1.time time
      , cr1.kbn kbn
      , cr1.cam_name cam_name, cr1.cam_name_en cam_name_en
    FROM captured_record cr1 
    where cr1.kbn in ('0', '1', '5') AND cr1.time BETWEEN ${mysqlQuery.formatParam(dtFrom)} and ${mysqlQuery.formatParam(dtTo)} `;
    sql += prj_id ? ` AND cr1.pj_id=${mysqlQuery.formatParam(prj_id)} ` : '';
    sql += location != '-1' ? ` AND cr1.loc_id=${mysqlQuery.formatParam(location)} ` : '';
    const likeCorp = mysqlQuery.formatParam('%' + corp + '%');
    sql += corp ? ` AND (cr1.corp_name like ${likeCorp} or cr1.corp_name_en like ${likeCorp}) ` : '';
    sql += dep ? ` AND (cr1.dep_name=${mysqlQuery.formatParam(dep)} or cr1.dep_name_en=${mysqlQuery.formatParam(dep)}) ` : '';
    sql += group ? ` AND (cr1.job_type=${mysqlQuery.formatParam(group)} or cr1.job_type_en=${mysqlQuery.formatParam(group)})` : '';
    sql += emp_id ? ` AND cr1.emp_id=` + mysqlQuery.formatParam(emp_id) : '';
    sql += remarks ? ` AND cr1.remarks=` + mysqlQuery.formatParam(remarks) : '';
    const likeName = mysqlQuery.formatParam('%' + emp_name + '%');
    sql += emp_name ? ` AND (cr1.emp_name like ${likeName} or cr1.emp_name_en like ${likeName} )` : '';

    const checkRes = authUtil.checkValid(tokenInfo);
    if (!checkRes) {
      respUtil.resp200(context, []);
      return;
    } else if (checkRes == 1) {
      sql += ' and ' + authUtil.getLimitCondition(tokenInfo, 'cr1.pj_id', 'cr1.loc_id', 'cr1.job_type', 'cr1.corp_name');
    }
    sql += ` order by cr1.emp_id, cr1.time`;

    const boundaryTime = dtFrom.split(' ');
    if (boundaryTime.length != 2) {
      reject('invalid time format')
    }
    const bnTime = boundaryTime[1];

    // console.log(sql);
    mysqlQuery.getCustomQueryResult(sql).then((lst) => {
      if (!lst || lst.length === 0) {
        resolve([]);
      }
      var result = [];
      var dayCount = getDayDiff(dtFrom, dtTo);

      lst.map((row) => {
        var filtered = result.filter((emp) => emp.emp_id == row.emp_id);
        var empRec;
        if (filtered && filtered.length > 0) {
          empRec = filtered[0];
        } else {
          empRec = {
            emp_id: row.emp_id,
            remarks: row.remarks ? row.remarks : (row.emp_id ? 'CB' + row.emp_id : ''),
            emp_name: row.emp_name,
            corp_name: row.corp_name,
            emp_name_en: row.emp_name_en,
            corp_name_en: row.corp_name_en,
            detail: []
          };
          for (let i = 0; i < dayCount; i++) {
            empRec.detail.push({
              date: i,
              times: []
            })
          }
          result.push(empRec);
        }
        var asNewTime = {
          intime: row.kbn == '0' || row.kbn == '5' ? row.time : '',
          incam: row.kbn == '0' || row.kbn == '5' ? row.cam_name : '',
          incam_en: row.kbn == '0' || row.kbn == '5' ? row.cam_name_en : '',
          outtime: row.kbn == '1' || row.kbn == '5' ? row.time : '',
          outcam: row.kbn == '1' || row.kbn == '5' ? row.cam_name : '',
          outcam_en: row.kbn == '1' || row.kbn == '5' ? row.cam_name_en : ''
        };
        var currentDay = empRec.detail.find(item => item.date == row.days);
        if (!currentDay) return;
        if (currentDay.times.length == 0) {
          currentDay.times.push(asNewTime);
        } else {
          var currentTime = currentDay.times[currentDay.times.length - 1];
          if (row.kbn == '0') {
            if (currentTime.outtime) {
              // another indoor after outdoor -> add one
              currentDay.times.push(asNewTime);
            } else {
              if (!currentTime.intime) {
                currentTime.intime = row.time;
                currentTime.incam = row.cam_name;
                currentTime.incam_en = row.cam_name_en;
              }
              // same indoor -> leave 1st one
            }
          } else {
            if (currentTime.intime) {
              // outdoor time update
              currentTime.outtime = row.time;
              currentTime.outcam = row.cam_name;
              currentTime.outcam_en = row.cam_name_en;
            }
            // ignore the beginning outdoor record
          }
        }
      });

      var calcResult = result.map(res => {
        return {
          emp_id: res.emp_id,
          remarks: res.remarks ? res.remarks : (res.emp_id ? 'CB_' + res.emp_id : ''),
          emp_name: res.emp_name,
          corp_name: res.corp_name,
          emp_name_en: res.emp_name_en,
          corp_name_en: res.corp_name_en,
          detail: res.detail.map(day => {
            var sumup = 0, intime = '', outtime = '', incam = '', outcam = '', incam_en = '', outcam_en = '';
            day.times.map((time) => {
              if (!intime || new Date(intime) > new Date(time.intime)) {
                intime = time.intime
                incam = time.incam
                incam_en = time.incam_en
              }
              if (!outtime || new Date(outtime) < new Date(time.outtime)) {
                outtime = time.outtime
                outcam = time.outcam
                outcam_en = time.outcam_en
              }
              if (outtime && intime && new Date(time.outtime) > new Date(time.intime)) {
                sumup += new Date(time.outtime) - new Date(time.intime);
              }
            })
            var dateValue = new Date(dtFrom);
            dateValue.setDate(dateValue.getDate() + day.date);
            return {
              date: moment(dateValue).format("YYYY-MM-DD"),
              intime: getOffsetTime(intime, bnTime),
              incam: incam,
              incam_en: incam_en,
              outtime: getOffsetTime(outtime, bnTime),
              outcam: outcam,
              outcam_en: outcam_en,
              t_sumup: sumup ? locationIndoor.formatMiliSeconds(sumup, lang) : '-',
              t_delta: outtime && intime && new Date(outtime) > new Date(intime) ? 
                  locationIndoor.formatMiliSeconds(new Date(outtime) - new Date(intime), lang) : '-'
            }
          })
        }
      });
      resolve(calcResult);
    });
  });
}

var getRecordByEmployee = function(event, lang, context, callback) {
  return new Promise((resolve, reject) => {
    authUtil.getInfoInToken(event).then((tokenInfo) => {
      selectRecords(event.queryStringParameters, lang, context, tokenInfo).then((res) => {
        resolve(res);
      }).catch((err) => {
        respUtil.resp400(context, err);
      });
    }).catch((err) => {
      respUtil.resp400(context, err);
    });
  })

}

exports.getRecByEmployee = function(event, context, callback) {
  var {lang} = event.queryStringParameters;
  getRecordByEmployee(event, lang, context).then(result => {
    respUtil.resp200(context, result);
  }).catch((err) => {
    respUtil.resp400(context, err);
  });
}
  
var getCSVContent = function(emps, lang) {
  var csv = lang == 'jp' ? '日付,社員番号,社員名,入場時間,退場時間'
    : 'Date,Employee Number, Enployee Name, Enter Time,Exit Time';
  csv += '\n'
  csv += emps.map((emp) => {
    return emp.detail.map(item => {
      return [
        item.date,
        emp.remarks ? emp.remarks : ('CB_' + emp.emp_id),
        lang == 'jp' ? emp.emp_name : emp.emp_name_en,
        item.intime,
        item.outtime
      ].join(',') + '\n';
    }).join('');
  }).join('');
  var sjisCodeArr = encoding.convert(
    encoding.stringToCode(csv),
    'SJIS',
    'UNICODE'
  )
  return sjisCodeArr;
}

exports.getAllCSV = function(event, context, callback) {
  var {lang} = event.queryStringParameters;
  getRecordByEmployee(event, lang, context).then(result => {
    if (result && result.length > 0) {
      const csvContent = getCSVContent(result, lang);
      const buf = Buffer.from(csvContent);
      respUtil.resp200Plain(context, buf.toString('base64'));
    } else {
      console.log('getRecordByEmployee no result');
      respUtil.resp200Plain(context, '');
    }
  }).catch((err) => {
    console.log(err);
    respUtil.resp400(context, err)
  })
}

var getEmployeeCSVContent = function(data, lang) {
  var csv = lang == 'jp' ? '日付,入場時刻,退場時刻,累計滞在時間,推定就業時間,入場カメラ名,退場カメラ名'
    : 'Date,Enter Time,Exit Time,Total Dur.,Speculate Dur.,Enter Camera,Exit Camera';
  csv += '\n'
  data.forEach(item => {
    var values = [
      '"' + item.date.split('-').join('/') + '"',
      '"' + (item.intime == '-' ? '' : item.intime) + '"',
      '"' + (item.outtime == '-' ? '' : item.outtime) + '"',
      '"' + (item.t_sumup == '-' ? '' : item.t_sumup) + '"',
      '"' + (item.t_delta == '-' ? '' : item.t_delta) + '"',
      '"' + item.incam + '"',
      '"' + item.outcam + '"'
    ];
    csv += values.join(',')
    csv += '\n'
  })
  var sjisCodeArr = encoding.convert(
    encoding.stringToCode(csv),
    'SJIS',
    'UNICODE'
  )
  return sjisCodeArr;
}

exports.getAllZipFile = function(event, context, callback) {
  // create a file to stream archive data to.
  var bufferAll = [];

  var output = new Writable({
    write: function (chunk, enc, cb) {
      // console.log('_write called');
      var buffer = Buffer.isBuffer(chunk) ? chunk : new Buffer(chunk, enc);
      bufferAll.push(buffer);
      // bufferAll = bufferAll ? Buffer.concat([bufferAll, buffer]) : buffer;
      cb();
    }
  }); 

  if (typeof output.on == 'function') {
    console.log('event binded');
    output.on('finish', function() {
      console.log('finish');
      var concated = Buffer.concat(bufferAll);
      respUtil.resp200Plain(context, concated.toString('base64'));
    })
  } else {
    console.log('event NOT binded(on is not function)');
  }

  var archive = archiver('zip', {
    zlib: { level: 5 } // Sets the compression level.
  });
  
  // good practice to catch this error explicitly
  archive.on('error', function(err) {
    console.log(err);
    throw err;
  });
  
  archive.pipe(output);
  var {lang} = event.queryStringParameters;
  getRecordByEmployee(event, lang, context).then(result => {
    if (result && result.length > 0) {
      result.map(emp => {
        var csv =  getEmployeeCSVContent(emp.detail, lang);
        var filename = `attendance_${(emp.remarks ? emp.remarks : ('CB_' + emp.emp_id)) + '_' + emp.emp_id + '_' + emp.emp_name}.csv`;
        // console.log('add file' + filename);
        archive.append(Buffer.from(csv), { name: filename });
      });
      archive.finalize();
      console.log('archive finalizing');
    } else {
      console.log('getRecordByEmployee no result');
      respUtil.resp200Plain(context, '');
    }
  }).catch((err) => {
    console.log(err);
    respUtil.resp400(context, err)
  })
 
}

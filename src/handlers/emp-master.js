var mysqlQuery = require('../lib/mysql-query')
var _ = require('lodash')
var respUtil = require('../lib/resp-util')
var authUtil = require('../lib/auth-util')
const s3util = require('../lib/storage-s3');

const DATE_COLUMNS = [
    'birthdate',
    'employmentdate',
    'examdate'
]

exports.getEmp = function (event, context, callback) {
    authUtil.getInfoInToken(event).then((tokenInfo) => {
        const likeName = mysqlQuery.formatParam('%' + event.queryStringParameters.name + '%');
        var sql = `
            SELECT
                id, 
                name, 
                name_en, 
                gender, 
                birthdate, 
                bloodtype, 
                bloodtype_sub, 
                address, 
                phone, 
                email, 
                emergeaddr, 
                emergephone, 
                kaishabango, 
                employmentdate, 
                experience, 
                shokushubango, 
                kenkohoken, 
                nenkinhoken, 
                koyohoken, 
                examdate, 
                remarks,
                job_type,
                job_type_en,
                corp_name,
                corp_name_en,
                dep_name,
                dep_name_en,
                training_flg,
                compare_ci,
                emp_mail,
                manager_mail
            from 
                employee emp
            where 
                (emp.name like ${likeName} or emp.name_en like ${likeName})
        `;
        if (event.queryStringParameters.id) {
            sql += ` and emp.id = ${mysqlQuery.formatParam(event.queryStringParameters.id)} `
        }
        if (event.queryStringParameters.remarks) {
            sql += ` and emp.remarks = ${mysqlQuery.formatParam(event.queryStringParameters.remarks)} `
        }
        
        if (tokenInfo.privilege != 'A') {
            var condLimit = authUtil.getLimitGrpCoCondition(tokenInfo, 'job_type', 'corp_name');
            if (condLimit === undefined) {
                respUtil.resp200(context, []);
                return;
            } else if (condLimit !== null) {
                sql = sql + ' and ' + condLimit;
            }    
        }
        mysqlQuery.globalQuery(sql, context);
    });
}

exports.getEmpCSV = function (event, context, callback) {
    authUtil.getInfoInToken(event).then((tokenInfo) => {
        var sql = `
            SELECT
                id, 
                name, 
                name_en, 
                gender, 
                birthdate, 
                bloodtype, 
                bloodtype_sub, 
                address, 
                phone, 
                email, 
                emergeaddr, 
                emergephone, 
                kaishabango, 
                employmentdate, 
                experience, 
                shokushubango, 
                kenkohoken, 
                nenkinhoken, 
                koyohoken, 
                examdate, 
                remarks,
                job_type,
                job_type_en,
                corp_name,
                corp_name_en,
                dep_name,
                dep_name_en,
                training_flg,
                compare_ci,
                emp_mail,
                manager_mail
            from 
                employee emp
            where 
                1 = 1 
        `;

        if (tokenInfo.privilege != 'A') {
            var condLimit = authUtil.getLimitGrpCoCondition(tokenInfo, 'job_type', 'corp_name');
            if (condLimit === undefined) {
                respUtil.resp200(context, []);
                return;
            } else if (condLimit !== null) {
                sql = sql + ' and ' + condLimit;
            }    
        }
        mysqlQuery.globalQuery(sql, context);
    });
}

var LIMIT_FLG = {
    NONE: 1, // 管理者と同様、何も制限はしません
    CORP: 2, // 指定会社以外の作業員新規・編集できません。
    EMP: 3, // 新規できません。作業者名・会社ID編集できません。
    BOTH: 4 // 2 + 3
}
// type=0 新規、type=1更新、type=9異常
var CHECK_RESULT = {
    NEW: 0,
    UPDATE: 1,
    ERROR: 9,
    SAME: -1
}

var CheckLimit = function(csvItem, existingItem, grpLimit, corpLimit) {
    if (corpLimit && corpLimit != -1) {
        if (corpLimit != csvItem.corp_name && corpLimit != csvItem.corp_name_en) {
            return CHECK_RESULT.ERROR;
        }
    }
    if (grpLimit && grpLimit != -1) {
        if (grpLimit != csvItem.job_type && grpLimit != csvItem.job_type_en) {
            return CHECK_RESULT.ERROR;
        }
    }
    if (existingItem) {
        // item exist
        var isAllEqual = true;
        for (const key in existingItem) {
            if (existingItem.hasOwnProperty(key)) {
                const prop = existingItem[key];
                var csvItemVal = csvItem[key];
                if (DATE_COLUMNS.indexOf(key) >= 0) {
                    csvItemVal = convertDate(csvItemVal);
                }
                if (csvItem.hasOwnProperty(key) && csvItemVal != prop) {
                    isAllEqual = false;
                    break;
                }
            }
        }
        if (isAllEqual) {
            return CHECK_RESULT.SAME;
        }
        return CHECK_RESULT.UPDATE;
    } else {
        // item not exist
        return CHECK_RESULT.NEW;  
    }
}

exports.checkEmpCSV = function (event, context, callback) {
    authUtil.getInfoInToken(event).then((tokenInfo) => {
        var reqData = (typeof event.body === 'string') ? JSON.parse(event.body) : event.body;
        var reqEmps = reqData.items;

        var ids = reqEmps.map(item => item.id).join(',');
        var sql = "SELECT * from employee where id in (" + mysqlQuery.formatInStr(ids) + ")";
        mysqlQuery.getGlobalQueryResult(sql).then((result) => {
            var indexed = {};
            result.forEach((existingItem) => {
                indexed[existingItem.id] = existingItem;
            });

            for (let j = reqEmps.length - 1; j >= 0; j--) {
                csvItem = reqEmps[j];
                const checkResult = CheckLimit(csvItem, indexed[csvItem.id], tokenInfo.limit_grp, tokenInfo.limit_corp);
                if (checkResult == CHECK_RESULT.SAME || checkResult == CHECK_RESULT.ERROR) {
                    reqEmps.splice(j, 1);
                } else {
                    csvItem.type = checkResult;
                }
            }
            respUtil.resp200(context, reqEmps);
        });
    });

}

var convertDate = function (str) {
    if (str) {
        var arrN = str.split('/');
        if (arrN.length == 3) {
            return _.padStart(arrN[0], 4, '0') + '-' + _.padStart(arrN[1], 2, '0') +'-' + _.padStart(arrN[2], 2, '0');
        }
    }
    return str;
}

exports.postEmp = function (event, context, callback) {
    var insertSql = 
        `INSERT INTO employee (
            id, 
            name, 
            name_en, 
            gender, 
            birthdate, 
            bloodtype, 
            bloodtype_sub, 
            address, 
            phone, 
            email, 
            emergeaddr, 
            emergephone, 
            kaishabango, 
            employmentdate, 
            experience, 
            shokushubango, 
            kenkohoken, 
            nenkinhoken, 
            koyohoken, 
            examdate, 
            remarks,
            job_type,
            job_type_en,
            corp_name,
            corp_name_en,
            dep_name,
            dep_name_en,
            compare_ci,
            emp_mail,
            manager_mail
        ) VALUES `;
    var inSqlLen = insertSql.length;
    var updateSql = `UPDATE employee set`;
    var updSqlLen = updateSql.length;

    var updSqlTmp = {
        id: [],
        name: [],
        name_en: [],
        gender: [],
        birthdate: [],
        bloodtype: [],
        bloodtype_sub: [],
        address: [],
        phone: [],
        email: [],
        emergeaddr: [],
        emergephone: [],
        kaishabango: [],
        employmentdate: [],
        experience: [],
        shokushubango: [],
        kenkohoken: [],
        nenkinhoken: [],
        koyohoken: [],
        examdate: [],
        remarks: [],
        job_type: [],
        job_type_en: [],
        corp_name: [],
        corp_name_en: [],
        dep_name: [],
        dep_name_en: [],
        compare_ci: [],
        emp_mail: [],
        manager_mail: []
    };
    var reqEmps = (typeof event.body === 'string') ? JSON.parse(event.body) : event.body;
    reqEmps.map((item, index) => {
        var { 
            id, 
            name, 
            name_en, 
            gender, 
            birthdate, 
            bloodtype, 
            bloodtype_sub, 
            address, 
            phone, 
            email, 
            emergeaddr, 
            emergephone, 
            kaishabango, 
            employmentdate, 
            experience, 
            shokushubango, 
            kenkohoken, 
            nenkinhoken, 
            koyohoken, 
            examdate, 
            remarks,
            job_type,
            job_type_en,
            corp_name,
            corp_name_en,
            dep_name,
            dep_name_en,
            compare_ci,
            emp_mail,
            manager_mail
        } = item;
        name = mysqlQuery.formatParam(name); 
        name_en = mysqlQuery.formatParam(name_en); 
        gender = mysqlQuery.formatParam(gender); 
        birthdate = mysqlQuery.formatParam(convertDate(birthdate)); 
        bloodtype = mysqlQuery.formatParam(bloodtype); 
        bloodtype_sub = mysqlQuery.formatParam(bloodtype_sub); 
        address = mysqlQuery.formatParam(address); 
        phone = mysqlQuery.formatParam(phone); 
        email = mysqlQuery.formatParam(email); 
        emergeaddr = mysqlQuery.formatParam(emergeaddr); 
        emergephone = mysqlQuery.formatParam(emergephone); 
        kaishabango = mysqlQuery.formatParam(kaishabango); 
        employmentdate = mysqlQuery.formatParam(convertDate(employmentdate)); 
        experience = mysqlQuery.formatParam(experience); 
        shokushubango = mysqlQuery.formatParam(shokushubango); 
        kenkohoken = mysqlQuery.formatParam(kenkohoken); 
        nenkinhoken = mysqlQuery.formatParam(nenkinhoken); 
        koyohoken = mysqlQuery.formatParam(koyohoken); 
        examdate = mysqlQuery.formatParam(convertDate(examdate)); 
        remarks = mysqlQuery.formatParam(remarks);
        job_type = mysqlQuery.formatParam(job_type);
        job_type_en = mysqlQuery.formatParam(job_type_en);
        corp_name = mysqlQuery.formatParam(corp_name);
        corp_name_en = mysqlQuery.formatParam(corp_name_en);
        dep_name = mysqlQuery.formatParam(dep_name);
        dep_name_en = mysqlQuery.formatParam(dep_name_en);
        compare_ci = mysqlQuery.formatParam(compare_ci);
        emp_mail = mysqlQuery.formatParam(emp_mail);
        manager_mail = mysqlQuery.formatParam(manager_mail);

        // type=0 新規、type=1 更新、type=9 異常データなにもしない
        if (item.type == 1) {
            // put origin id in array and  then escape
            updSqlTmp.id.push(id);
            id = mysqlQuery.formatParam(id);
            updSqlTmp.name.push(` when id = ${id} then ${name} `);
            updSqlTmp.name_en.push(` when id = ${id} then ${name_en} `);
            updSqlTmp.gender.push(` when id = ${id} then ${gender} `);
            updSqlTmp.birthdate.push(` when id = ${id} then ${birthdate} `);
            updSqlTmp.bloodtype.push(` when id = ${id} then ${bloodtype} `);
            updSqlTmp.bloodtype_sub.push(` when id = ${id} then ${bloodtype_sub} `);
            updSqlTmp.address.push(` when id = ${id} then ${address} `);
            updSqlTmp.phone.push(` when id = ${id} then ${phone} `);
            updSqlTmp.email.push(` when id = ${id} then ${email} `);
            updSqlTmp.emergeaddr.push(` when id = ${id} then ${emergeaddr} `);
            updSqlTmp.emergephone.push(` when id = ${id} then ${emergephone} `);
            updSqlTmp.kaishabango.push(` when id = ${id} then ${kaishabango} `);
            updSqlTmp.employmentdate.push(` when id = ${id} then ${employmentdate} `);
            updSqlTmp.experience.push(` when id = ${id} then ${experience} `);
            updSqlTmp.shokushubango.push(` when id = ${id} then ${shokushubango} `);
            updSqlTmp.kenkohoken.push(` when id = ${id} then ${kenkohoken} `);
            updSqlTmp.nenkinhoken.push(` when id = ${id} then ${nenkinhoken} `);
            updSqlTmp.koyohoken.push(` when id = ${id} then ${koyohoken} `);
            updSqlTmp.examdate.push(` when id = ${id} then ${examdate} `);
            updSqlTmp.remarks.push(` when id = ${id} then ${remarks} `);
            updSqlTmp.job_type.push(` when id = ${id} then ${job_type} `);            
            updSqlTmp.job_type_en.push(` when id = ${id} then ${job_type_en} `);            
            updSqlTmp.corp_name.push(` when id = ${id} then ${corp_name} `);            
            updSqlTmp.corp_name_en.push(` when id = ${id} then ${corp_name_en} `);            
            updSqlTmp.dep_name.push(` when id = ${id} then ${dep_name} `);            
            updSqlTmp.dep_name_en.push(` when id = ${id} then ${dep_name_en} `);
            updSqlTmp.compare_ci.push(` when id = ${id} then ${compare_ci} `);  
            updSqlTmp.emp_mail.push(` when id = ${id} then ${emp_mail} `);  
            updSqlTmp.manager_mail.push(` when id = ${id} then ${manager_mail} `);
        } else if (item.type == 0) {
            if (insertSql.length > inSqlLen) {
                insertSql += `,`;
            }
            insertSql += `(
                ${mysqlQuery.formatParam(id)}, 
                ${name}, 
                ${name_en}, 
                ${gender}, 
                ${birthdate}, 
                ${bloodtype}, 
                ${bloodtype_sub}, 
                ${address}, 
                ${phone}, 
                ${email}, 
                ${emergeaddr}, 
                ${emergephone}, 
                ${kaishabango}, 
                ${employmentdate}, 
                ${experience},
                ${shokushubango},
                ${kenkohoken},
                ${nenkinhoken},
                ${koyohoken},
                ${examdate},
                ${remarks},
                ${job_type},
                ${job_type_en},
                ${corp_name},
                ${corp_name_en},
                ${dep_name},
                ${dep_name_en},
                ${compare_ci},
                ${emp_mail},
                ${manager_mail}
            )`;
        } else {
            return;
        }
    });
    if (updSqlTmp.id.length > 0) {
        updateSql += ` name = (case`;
        for (var i = 0; i < updSqlTmp.name.length; i++) {
            updateSql += updSqlTmp.name[i];
        }
        updateSql += `end),`;
        updateSql += ` name_en = (case`;
        for (var i = 0; i < updSqlTmp.name_en.length; i++) {
            updateSql += updSqlTmp.name_en[i];
        }
        updateSql += `end),`;
        updateSql += ` gender = (case`;
        for (var i = 0; i < updSqlTmp.gender.length; i++) {
            updateSql += updSqlTmp.gender[i];
        }
        updateSql += `end),`;
        updateSql += ` birthdate = (case`;
        for (var i = 0; i < updSqlTmp.birthdate.length; i++) {
            updateSql += updSqlTmp.birthdate[i];
        }
        updateSql += `end),`;
        updateSql += ` bloodtype = (case`;
        for (var i = 0; i < updSqlTmp.bloodtype.length; i++) {
            updateSql += updSqlTmp.bloodtype[i];
        }
        updateSql += `end),`;
        updateSql += ` bloodtype_sub = (case`;
        for (var i = 0; i < updSqlTmp.bloodtype_sub.length; i++) {
            updateSql += updSqlTmp.bloodtype_sub[i];
        }
        updateSql += `end),`;
        updateSql += ` address = (case`;
        for (var i = 0; i < updSqlTmp.address.length; i++) {
            updateSql += updSqlTmp.address[i];
        }
        updateSql += `end),`;
        updateSql += ` phone = (case`;
        for (var i = 0; i < updSqlTmp.phone.length; i++) {
            updateSql += updSqlTmp.phone[i];
        }
        updateSql += `end),`;
        updateSql += ` email = (case`;
        for (var i = 0; i < updSqlTmp.email.length; i++) {
            updateSql += updSqlTmp.email[i];
        }
        updateSql += `end),`;
        updateSql += ` emergeaddr = (case`;
        for (var i = 0; i < updSqlTmp.emergeaddr.length; i++) {
            updateSql += updSqlTmp.emergeaddr[i];
        }
        updateSql += `end),`;
        updateSql += ` emergephone = (case`;
        for (var i = 0; i < updSqlTmp.emergephone.length; i++) {
            updateSql += updSqlTmp.emergephone[i];
        }
        updateSql += `end),`;
        updateSql += ` kaishabango = (case`;
        for (var i = 0; i < updSqlTmp.kaishabango.length; i++) {
            updateSql += updSqlTmp.kaishabango[i];
        }
        updateSql += `end),`;
        updateSql += ` employmentdate = (case`;
        for (var i = 0; i < updSqlTmp.employmentdate.length; i++) {
            updateSql += updSqlTmp.employmentdate[i];
        }
        updateSql += `end),`;
        updateSql += ` experience = (case`;
        for (var i = 0; i < updSqlTmp.experience.length; i++) {
            updateSql += updSqlTmp.experience[i];
        }
        updateSql += `end),`;
        updateSql += ` shokushubango = (case`;
        for (var i = 0; i < updSqlTmp.shokushubango.length; i++) {
            updateSql += updSqlTmp.shokushubango[i];
        }
        updateSql += `end),`;
        updateSql += ` kenkohoken = (case`;
        for (var i = 0; i < updSqlTmp.kenkohoken.length; i++) {
            updateSql += updSqlTmp.kenkohoken[i];
        }
        updateSql += `end),`;
        updateSql += ` nenkinhoken = (case`;
        for (var i = 0; i < updSqlTmp.nenkinhoken.length; i++) {
            updateSql += updSqlTmp.nenkinhoken[i];
        }
        updateSql += `end),`;
        updateSql += ` koyohoken = (case`;
        for (var i = 0; i < updSqlTmp.koyohoken.length; i++) {
            updateSql += updSqlTmp.koyohoken[i];
        }
        updateSql += `end),`;
        updateSql += ` examdate = (case`;
        for (var i = 0; i < updSqlTmp.examdate.length; i++) {
            updateSql += updSqlTmp.examdate[i];
        }
        updateSql += `end),`;
        updateSql += ` remarks = (case`;
        for (var i = 0; i < updSqlTmp.remarks.length; i++) {
            updateSql += updSqlTmp.remarks[i];
        }
        updateSql += `end),`;
        updateSql += ` job_type = (case`;
        for (var i = 0; i < updSqlTmp.job_type.length; i++) {
            updateSql += updSqlTmp.job_type[i];
        }
        updateSql += `end),`;
        updateSql += ` job_type_en = (case`;
        for (var i = 0; i < updSqlTmp.job_type_en.length; i++) {
            updateSql += updSqlTmp.job_type_en[i];
        }
        updateSql += `end),`;
        updateSql += ` corp_name = (case`;
        for (var i = 0; i < updSqlTmp.corp_name.length; i++) {
            updateSql += updSqlTmp.corp_name[i];
        }
        updateSql += `end),`;
        updateSql += ` corp_name_en = (case`;
        for (var i = 0; i < updSqlTmp.corp_name_en.length; i++) {
            updateSql += updSqlTmp.corp_name_en[i];
        }
        updateSql += `end), `;
        updateSql += ` dep_name = (case`;
        for (var i = 0; i < updSqlTmp.dep_name.length; i++) {
            updateSql += updSqlTmp.dep_name[i];
        }
        updateSql += `end),`;
        updateSql += ` dep_name_en = (case`;
        for (var i = 0; i < updSqlTmp.dep_name_en.length; i++) {
            updateSql += updSqlTmp.dep_name_en[i];
        }
        updateSql += `end),`;
        updateSql += ` compare_ci = (case`;
        for (var i = 0; i < updSqlTmp.compare_ci.length; i++) {
            updateSql += updSqlTmp.compare_ci[i];
        }
        updateSql += `end),`;
        updateSql += ` emp_mail = (case`;
        for (var i = 0; i < updSqlTmp.emp_mail.length; i++) {
            updateSql += updSqlTmp.emp_mail[i];
        }
        updateSql += `end),`;
        updateSql += ` manager_mail = (case`;
        for (var i = 0; i < updSqlTmp.manager_mail.length; i++) {
            updateSql += updSqlTmp.manager_mail[i];
        }
        updateSql += `end) `;
        updateSql += `where id in (`;
        for (var i = 0; i < updSqlTmp.id.length; i++) {
            if (i > 0) {
                updateSql += `,`;
            }
            updateSql += mysqlQuery.formatParam(updSqlTmp.id[i]);
        }
        updateSql += `)`;
    }
    var exeSqls = [];
    if (updateSql.length > updSqlLen) {
        exeSqls.push(mysqlQuery.getGlobalQueryResult(updateSql));
    }
    if (insertSql.length > inSqlLen) {
        exeSqls.push(mysqlQuery.getGlobalQueryResult(insertSql));
    }
    if (exeSqls.length === 0) {
        respUtil.resp200(context, []);
        return;
    }
    Promise.all(exeSqls).then(values => {
        respUtil.resp200(context, values);
    });
}

exports.postEmpSingle = function (event, context, callback) {
    authUtil.getInfoInToken(event).then((tokenInfo) => {
        if (!tokenInfo.username) {
          respUtil.resp400(context);
          return;
        }
        var info = (typeof event.body === 'string') ? JSON.parse(event.body) : event.body
        if (!info) {
          respUtil.resp400(context, '');
          return;
        }
        var sql = `insert into employee (
            id, 
            name, 
            name_en, 
            gender, 
            birthdate, 
            bloodtype, 
            bloodtype_sub, 
            address, 
            phone, 
            email, 
            emergeaddr, 
            emergephone, 
            kaishabango, 
            employmentdate, 
            experience, 
            shokushubango, 
            kenkohoken, 
            nenkinhoken, 
            koyohoken, 
            examdate, 
            remarks,
            job_type,
            job_type_en,
            corp_name,
            corp_name_en,
            dep_name,
            dep_name_en,
            training_flg,
            compare_ci,
            emp_mail,
            manager_mail
            ) ` +
        ` VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ` +
        ` on DUPLICATE KEY UPDATE 
            name = ?,
            name_en = ?, 
            gender = ?, 
            birthdate = ?, 
            bloodtype = ?, 
            bloodtype_sub = ?, 
            address = ?, 
            phone = ?, 
            email = ?, 
            emergeaddr = ?, 
            emergephone = ?, 
            kaishabango = ?, 
            employmentdate = ?, 
            experience = ?,
            shokushubango = ?,
            kenkohoken = ?,
            nenkinhoken = ?,
            koyohoken = ?,
            examdate = ?,
            remarks = ?,
            job_type = ?,
            job_type_en = ?,
            corp_name = ?,
            corp_name_en = ?,
            dep_name = ?,
            dep_name_en = ?,
            training_flg = ?,
            compare_ci = ?,
            emp_mail = ?,
            manager_mail = ?
        `;
        sql = mysqlQuery.formatSql(sql, info.id, info.name, info.name_en, info.gender.id, info.birthdate, info.bloodtype, info.bloodtype_sub, info.address, info.phone, info.email, info.emergeaddr, info.emergephone, info.kaishabango, info.employmentdate, info.experience, info.shokushubango, info.kenkohoken.id, info.nenkinhoken.id, info.koyohoken.id, info.examdate, info.remarks, info.job_type, info.job_type_en, info.corp_name, info.corp_name_en, info.dep_name, info.dep_name_en, info.training_flg, info.compare_ci.id, info.emp_mail ? '1':null, info.manager_mail ? '1':null,
            info.name, info.name_en, info.gender.id, info.birthdate, info.bloodtype, info.bloodtype_sub, info.address, info.phone, info.email, info.emergeaddr, info.emergephone, info.kaishabango, info.employmentdate, info.experience, info.shokushubango, info.kenkohoken.id, info.nenkinhoken.id, info.koyohoken.id, info.examdate, info.remarks, info.job_type, info.job_type_en, info.corp_name, info.corp_name_en, info.dep_name, info.dep_name_en, info.training_flg, info.compare_ci.id, info.emp_mail ? '1':null, info.manager_mail ? '1':null);
        mysqlQuery.customQuery(sql, context);
    }).catch((err) => {
        console.log(err);
        respUtil.resp400(context, err);
    });
}

exports.delEmp = function (event, context, callback) {
    var info = (typeof event.body === 'string') ? JSON.parse(event.body) : event.body
    var delIds = info.delIds;
    var sql = "delete from employee where id in (" + mysqlQuery.formatInStr(delIds) + ")";

    const sqlGetOld = `select job_type, job_type_en, corp_name, corp_name_en
        from employee where id in (${mysqlQuery.formatInStr(delIds)})`;
    mysqlQuery.getGlobalQueryResult(sqlGetOld).then((oldNames) => {
        const job_type = [], job_type_en = [], corp_name = [], corp_name_en = [];
        oldNames.forEach((old) => {
            if (job_type.indexOf(old.job_type) === -1) {
                job_type.push(old.job_type);
            }
            if (job_type_en.indexOf(old.job_type_en) === -1) {
                job_type_en.push(old.job_type_en);
            }
            if (corp_name.indexOf(old.corp_name) === -1) {
                corp_name.push(old.corp_name);
            }
            if (corp_name_en.indexOf(old.corp_name_en) === -1) {
                corp_name_en.push(old.corp_name_en);
            }
        });
        mysqlQuery.getGlobalQueryResult(sql).then(() => {
            respUtil.resp200(context, '');
        });
    });
}

/**
* 学習画像取得
*/
exports.getEmpImage = function (event, context, callback) {
    console.log(event.queryStringParameters);
    const {id, remarks} = event.queryStringParameters;
    authUtil.getInfoInToken(event).then((info) => {
      if (!info || !info.authorized){
        respUtil.resp400(context, 'you ar not login');
      } else {
        if (id && id.length > 0) {
            s3util.getEmpImage(remarks != '' && remarks != null ? remarks : 'CB_' + id, 'employeePhoto').then((result) => {
            respUtil.resp200(context,result);
          });
        } else {
            respUtil.resp200(context,{});
        }
      }
    });
}

/**
* 従業員情報取得
*/
exports.getEmpInfo = async function (emp_id) {
    let sql = 'select * from employee where id = ?';
    sql = mysqlQuery.formatSql(sql,emp_id);
    let empinfo = await mysqlQuery.getGlobalQueryResult(sql);
    return empinfo[0];
}
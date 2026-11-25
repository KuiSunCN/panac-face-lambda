process.env.NODE_ENV = 'test';
global.tokens = {
    global: null,
    custom: null
}
path = require('path');
mysqlHelper = require("./mysql-helper");
chai = require('chai');
chaiHttp = require('chai-http');
should = chai.should();
expect = chai.expect;
// let server = require('../main');
server = process.env.apibase || "http://localhost:3100";
chai.use(chaiHttp);

/*
 An API server for serve serverless functions locally
*/

var express = require('express'),
  bodyParser = require('body-parser'),
  yaml = require('js-yaml'),
  fs = require('fs'),
  cors = require('cors'),
  multer  = require('multer'),
  upload = multer();

var app = express();
app.use(cors());
app.use(bodyParser.json({
  limit: '50mb', extended: true
}));
app.use(bodyParser.urlencoded({
  limit: '50mb', extended: true
}));

var handlers = [
  {
    name: 'src/master-handler',
    def: require('./src/master-handler')
  },
  {
    name: 'src/info-handler',
    def: require('./src/info-handler')
  },
  {
    name: 'src/auth-handler',
    def: require('./src/auth-handler')
  },
  {
		name: 'src/compare-handler',
		def: require('./src/compare-handler')
	},
  {
    name: 'src/s3-handler',
    def: require('./src/s3-handler')
  },
  {
    name: 'src/s3-maintain',
    def: require('./src/s3-maintain')
  }
]

var getHandler = function(name) {
  return handlers.filter(item => item.name === name)[0].def;
  // for (var key in handlers) {
  //   if (handlers.hasOwnProperty(key) && handlers[key].name === name) {
  //     return handlers[key].def;      
  //   }
  // }
  // return undefined;
}

var wrap_event = {}
var wrap_context = {}
var wrap_callback = {}

// Get serverless yaml
try {
  var doc = yaml.safeLoad(fs.readFileSync('serverless.yml', 'utf8'));
  // console.log(doc);
  if (doc && doc.functions) {

    var handlerInfo = [];
    // implementation of lambda auth bridge
    var needAuthHandlerInfo = [];
    var authHandler;

    for (var key in doc.functions) {
      var found = false;
      if (doc.functions.hasOwnProperty(key)) {
        var element = doc.functions[key];
        if (element.handler) {
          var arr = element.handler.split('.');
          var handler = getHandler(arr[0]);
          if (typeof(handler[arr[1]]) === 'function') {
            var h_function = handler[arr[1]];
            if (h_function) {
              // let me hard-coding the unique auth handler
              if (!authHandler && element.handler === 'src/auth-handler.validateToken_c') {
                authHandler = h_function;
              }
              found = true;
              var path = '';
              var method = '';
              var authorizer = '';
              if (element.events && element.events[0].http) {
                path = element.events[0].http.path;
                path = path.split('{').join(':').split('}').join('');
                method = element.events[0].http.method;
                authorizer = element.events[0].http.authorizer;
              }
              // default path for non http triggered function
              path = path ? path : '/' + element.handler;
              var httpHandler = null;
              switch (method) {
                case 'get':
                  httpHandler = app.get;
                  break;
                case 'post':
                  httpHandler = app.post;          
                  break;
                case 'delete':
                  httpHandler = app.delete;
                  break;
                default:
                  // a default hander for non http triggered function
                  httpHandler = app.get;
                  break;
              }

              var hdlr = {
                name: key,
                path: path,
                method: method,
                handlerFunction: h_function,
                handlerName: element.handler,
                authorizer: authorizer,
                httpHandler: httpHandler
              };
              if (authorizer) {
                needAuthHandlerInfo.push(hdlr)
              } else {
                handlerInfo.push(hdlr)
              }
            }
          }
        }
      }

      if (!found) {
        console.log(`not found function ${key} ...`)
      }
    }

    console.log('# API *NO* need to authorized:')
    handlerInfo.map((h) => {
      var handlerFunction = h.handlerFunction;
      console.log(`'${h.path}' (${h.method}) for function: '${h.name}' (${h.handlerName}) `);
      var cpUpload = upload.array('files', 99);
      h.httpHandler.call(app, h.path, cpUpload, function(req, res) {
        handlerFunction.call(this, {
          body: req.body,
          files: req.files,
          queryStringParameters: req.query,
          pathParameters : req.params,
          headers: req.headers,
          requestContext: {
            identity: {
              sourceIp: req.connection.remoteAddress
            }
          }
        }, {
          succeed: function(response) {
            for (var hdkey in response.headers) {
              if (response.headers.hasOwnProperty(hdkey)) {
                res.setHeader(hdkey, response.headers[hdkey]);
              }
            }
            res.status(response.statusCode).send(response.body);
          },
          fail: function(nullp, param) {
            for (var hdkey in param.headers) {
              if (param.headers.hasOwnProperty(hdkey)) {
                res.setHeader(hdkey, param.headers[hdkey]);
              }
            }
            res.status(param.statusCode).send(param.body);
          }
        }, (nothing, response) => {
          res.status(200).send(response);
        });
      });
    })

    console.log('# API *NEED* to authorized:')
    needAuthHandlerInfo.map((h) => {
      var handlerFunction = h.handlerFunction;
      console.log(`'${h.path}' (${h.method}) for function: '${h.name}' (${h.handlerName}) `);
      var cpUpload = upload.array('files', 99);
      h.httpHandler.call(app, h.path, cpUpload, function(req, res) {
        console.log('call auth handler with header ...');
        var token = '';
        for (let index = 0; index < req.rawHeaders.length; index++) {
          if (req.rawHeaders[index] === 'Authorization') {
            token = req.rawHeaders[index + 1]
          }
        }
        console.log(token);
        var invokeTarget = function (req, res) {
          console.log('authorized!');
          handlerFunction.call(this, {
              body: req.body,
              files: req.files,
              queryStringParameters: req.query,
              pathParameters : req.params,
              headers: req.headers
          }, {
              succeed: function(response) {
                  for (var hdkey in response.headers) {
                      if (response.headers.hasOwnProperty(hdkey)) {
                          res.setHeader(hdkey, response.headers[hdkey]);
                      }
                  }
                  res.status(response.statusCode).send(response.body);
              },
              fail: function(nullp, param) {
                  for (var hdkey in param.headers) {
                      if (param.headers.hasOwnProperty(hdkey)) {
                          res.setHeader(hdkey, param.headers[hdkey]);
                      }
                  }
                  res.status(param.statusCode).send(param.body);
              }
          }, (nothing, response) => {
              res.status(200).send(response);
          });
        }

        authHandler.call(this, {
          authorizationToken: token
        }, {
          succeed: function() {
            invokeTarget(req, res);
          },
          fail: function(msg) {
            console.log('authorize fail:' + msg);
            res.status(401).send(msg);
          }
        }, function() {
          // callback
          invokeTarget(req, res);
        });
      });
    });

  }

} catch (e) {
  console.log(e);
}

var port = 3100;
console.log();
console.log(`listening at port: ${port}...`);
app.listen(port);

module.exports = app;
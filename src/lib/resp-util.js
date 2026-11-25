const storages3 = require('./storage-s3');
const maxLambdaPayload = 5000000;

exports.resp400 = function (context, body) {
  context.succeed({
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*"
    },
    statusCode: 400,
    body: JSON.stringify(body)
  });
}

exports.resp400Plain = function (context, body) {
  context.succeed({
    headers: {
      "Content-Type": "text/plain",
      "Access-Control-Allow-Origin": "*"
    },
    statusCode: 400,
    body: body
  });
}

exports.resp403 = function (context) {
  context.succeed({
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*"
    },
    statusCode: 403,
    body: "not authorized"
  });
}

exports.resp200 = function (context, body) {
  var content = JSON.stringify(body);
  const contentType = "application/json";
  resp200Plain(context, content, contentType);
}

exports.resp500 = function (context, body) {
  context.succeed({
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*"
    },
    statusCode: 500,
    body: JSON.stringify(body)
  });
}

exports.resp401 = function (context, body) {
  context.succeed({
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*"
    },
    statusCode: 401,
    body: JSON.stringify(body)
  });
}

function resp200Plain (context, content, contentType = "text/plain") {
  var buffer = Buffer.from(content, 'utf-8')
  if (buffer.length > maxLambdaPayload) {
    respRedirectS3(context, buffer);
  } else {
    context.succeed({
      headers: {
        "Content-Type": contentType,
        "Access-Control-Allow-Origin": "*"
      },
      statusCode: 200,
      body: content
    });
  }
}

exports.resp200Plain = resp200Plain;

function respRedirectS3 (context, buffer) {
  const filename = new Date().toISOString().split(':').join('') + '__' + Math.random().toString(36).substr(2, 8) + '.json';
  storages3.saveBuffer(filename, buffer).then((result) => {
    context.succeed({
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*"
      },
      statusCode: 200,
      body: JSON.stringify({
        redirect: true,
        location: result.Location
      })
    });
  })
}

exports.respRedirectS3 = respRedirectS3;
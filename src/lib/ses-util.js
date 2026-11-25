const AWS = require('aws-sdk');
const secret = process.env.S3_SECRET.split(',');
const ses = new AWS.SES({
  accessKeyId: secret[0],
  secretAccessKey: secret[1],
  region: "us-east-1"
});

exports.getIVA = function (mailAddr) {
  return new Promise((resolve, reject) => {
    let params = {
      Identities: [
        mailAddr
      ]
    };
    ses.getIdentityVerificationAttributes(params, function(err, data) {
      if (err) console.log(err, err.stack); 
      else     console.log(data);  
      resolve(data.VerificationAttributes);
    });
  });
}

exports.verifyEmailAddress = function (mailAddr) {
  return new Promise((resolve, reject) => {
    var params = {
      EmailAddress: mailAddr
     };
    ses.verifyEmailAddress(params, function(err, data) {
      if (err) console.log(err, err.stack); 
      else     console.log(data);  
      resolve({});
    });
  });
}

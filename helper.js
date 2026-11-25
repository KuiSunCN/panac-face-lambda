var Bcrypt = require("bcryptjs");
var TwoFactor = require('node-2fa');
var b32 = require('thirty-two');
var notp = require('notp');

var usage = function() {
    console.log('-----------------------------------------------')
    console.log("helper.js generate or verify hash/secret/token");
    console.log('-----------------------------------------------')
    console.log("usage: node helper.js -c <your text>             --> create hash");
    console.log("       node helper.js -v <your text> <your hash> --> verify hash");
    console.log("       node helper.js -s                         --> generate secret");
    console.log("       node helper.js -t <your secret>           --> generate token");
}

var generateToken = function(secret) {
    if (!secret || !secret.length) return null;
    var unformatted = secret.replace(/\W+/g, '').toUpperCase();
    var bin = b32.decode(unformatted);
    return {
        token: notp.totp.gen(bin, {
            time: 100
        })
    };
};

if (process.argv.length > 2) {
    switch (process.argv[2]) {
        case '-c':
            if (process.argv.length === 4) {
                console.log('hash for "' + process.argv[3] + '"');
                console.log(Bcrypt.hashSync(process.argv[3]));
            } else {
                usage();
            }  
            break;
    
        case '-v':
            if (process.argv.length === 5) {
                console.log(process.argv[3])
                console.log(process.argv[4])
                console.log(Bcrypt.compareSync(process.argv[3], process.argv[4]));
            } else {
                usage();
            }         
            break;

        case '-s':
            if (process.argv.length === 3) {
                console.log(TwoFactor.generateSecret());
            } else {
                usage();
            }         
            break;

        case '-t':
            if (process.argv.length === 4) {
                // console.log(TwoFactor.generateToken(process.argv[3]));
                console.log(new Date().toLocaleTimeString());
                console.log(generateToken(process.argv[3]).token)
            } else {
                usage();
            }         
            break;

        default:
            usage();
            break;
    }

} else {
    usage();
}
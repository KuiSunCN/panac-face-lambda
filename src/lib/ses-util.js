const {
  SESClient,
  GetIdentityVerificationAttributesCommand,
  VerifyEmailIdentityCommand,
} = require("@aws-sdk/client-ses");

const sesClient = new SESClient({
  region: "us-east-1",
});

exports.getIVA = async function (mailAddr) {
  try {
    const command = new GetIdentityVerificationAttributesCommand({
      Identities: [mailAddr],
    });
    const data = await sesClient.send(command);
    console.log(data);
    return data.VerificationAttributes;
  } catch (err) {
    console.error(err);
    throw err;
  }
};

exports.verifyEmailAddress = async function (mailAddr) {
  try {
    const command = new VerifyEmailIdentityCommand({
      EmailAddress: mailAddr,
    });
    const data = await sesClient.send(command);
    console.log(data);
    return {};
  } catch (err) {
    console.error(err);
    throw err;
  }
};
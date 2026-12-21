const { sendEmail } = require("./emailService");

// The code is passed only to the existing mail service and is never logged.
const sendOtpEmail = async ({ email, otp, validityMinutes }, deliver = sendEmail) => {
    const text =
        "Your DevCollab verification code is " +
        otp +
        ". It expires in " +
        validityMinutes +
        " minutes. If you did not request this code, ignore this email.";
    const html =
        "<p>Your DevCollab verification code is <strong>" +
        otp +
        "</strong>.</p><p>It expires in " +
        validityMinutes +
        " minutes. If you did not request this code, ignore this email.</p>";
    await deliver({ to: email, subject: "Your DevCollab verification code", text, html });
};

module.exports = { sendOtpEmail };

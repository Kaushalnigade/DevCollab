const { sendEmail } = require("./emailService");

// The code is passed only to the existing mail service and is never logged.
const sendOtpEmail = async ({ email, otp, validityMinutes, purpose }, deliver = sendEmail) => {
    const reason =
        {
            "password-recovery": "password reset",
            "email-change": "email change",
        }[purpose] || "verification";
    const text =
        "Your DevCollab " +
        reason +
        " code is " +
        otp +
        ". It expires in " +
        validityMinutes +
        " minutes. If you did not request this code, ignore this email.";
    const html =
        "<p>Your DevCollab " +
        reason +
        " code is <strong>" +
        otp +
        "</strong>.</p><p>It expires in " +
        validityMinutes +
        " minutes. If you did not request this code, ignore this email.</p>";
    await deliver({ to: email, subject: "Your DevCollab " + reason + " code", text, html });
};

const sendAccountSecurityEmail = async ({ email, purpose }, deliver = sendEmail) => {
    const emailChanged = purpose === "email-change";
    const subject = emailChanged
        ? "Your DevCollab email was changed"
        : "Your DevCollab password was reset";
    const guidance = emailChanged
        ? "If you did not make this change, secure your mailbox and contact your workspace administrator for help."
        : "If you did not make this change, secure this mailbox and use Forgot password to reset your DevCollab password.";
    const sessions = "Existing DevCollab sessions were signed out.";
    await deliver({
        to: email,
        subject,
        text: subject + ". " + sessions + " " + guidance,
        html: "<p>" + subject + ".</p><p>" + sessions + " " + guidance + "</p>",
    });
};

module.exports = { sendOtpEmail, sendAccountSecurityEmail };

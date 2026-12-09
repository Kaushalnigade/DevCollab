const path = require("path");

const recipientIndex = process.argv.indexOf("--to");
const recipient = recipientIndex >= 0 ? process.argv[recipientIndex + 1] : "";
const confirmed = process.argv.includes("--confirm-send");

if (!recipient || recipient.startsWith("--") || !confirmed) {
    console.error(
        "Usage: node scripts/manual/sendTestEmail.js --to <recipient-address> --confirm-send"
    );
    process.exitCode = 1;
} else {
    require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });
    const { getSafeDiagnostic, sendEmail } = require("../../services/emailService");

    sendEmail({
        to: recipient,
        subject: "DevCollab SMTP diagnostic",
        text: "This is a manually requested DevCollab SMTP delivery test.",
        html: "<p>This is a manually requested DevCollab SMTP delivery test.</p>",
    })
        .then(() => {
            console.log("The SMTP service accepted the diagnostic message.");
        })
        .catch((error) => {
            const diagnostic = getSafeDiagnostic(error);
            console.error(`SMTP diagnostic category: ${diagnostic.category}.`);
            console.error(`Diagnostic code: ${diagnostic.code}.`);
            process.exitCode = 1;
        });
}

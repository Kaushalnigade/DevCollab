const http = require("node:http");
const { isIP } = require("node:net");
const path = require("node:path");
if (require.main === module) {
    require("dotenv").config({ path: path.join(__dirname, ".env"), quiet: true });
}

const mongoose = require("mongoose");
const { Server } = require("socket.io");
const connectDB = require("./config/db");
const { getUploadDirectory } = require("./config/uploadStorage");
const { createApp } = require("./app");
const setupSocket = require("./socket/socket");
const { setIO } = require("./utils/socket");
const {
    validateEmailVerificationConfiguration,
    verifyOtpDatabaseReadiness,
    verifyUserEmailIndex,
} = require("./config/otpReadiness");
const { integer, readSecurityConfig, socketOptions } = require("./config/security");
const { getJwtSecret, readJwtSettings } = require("./services/authTokens");
const { readLoginLimits } = require("./services/loginRateLimit");
const LoginRateLimit = require("./models/LoginRateLimit");
const User = require("./models/User");

const startupMessages = {
    AUTH_CONFIG: "Check JWT settings and login rate limits.",
    HTTP_CONFIG: "Check HOST, PORT, CLIENT_ORIGINS and HTTP security settings.",
    STORAGE_CONFIG: "Check that the persistent upload directory exists and is writable.",
    EMAIL_CONFIG: "Check authentication flags, OTP settings and SMTP configuration.",
    DB_CONFIG: "Set MONGODB_URI to the intended MongoDB database.",
    DB_CONNECT: "Check MongoDB DNS, network access and database authentication.",
    AUTH_INDEXES: "Check the users.email unique index, login TTL index and index permissions.",
    OTP_DATABASE: "Check transaction support and required OTP collections and indexes.",
    HTTP_LISTEN: "Check whether the configured port is available.",
};

// Report the failed stage without revealing driver, provider or configuration values.
async function startupStage(code, operation) {
    try {
        return await operation();
    } catch {
        throw Object.assign(new Error(startupMessages[code]), { code });
    }
}

async function readStartupConfiguration() {
    await startupStage("AUTH_CONFIG", () => {
        getJwtSecret();
        readJwtSettings();
        readLoginLimits();
    });
    const { port, host, security } = await startupStage("HTTP_CONFIG", () => {
        const host = process.env.HOST || undefined;
        if (host && !isIP(host)) throw new Error("Invalid HOST");
        return {
            port: integer(process.env, "PORT", 5000, 1, 65535),
            host,
            security: readSecurityConfig(),
        };
    });
    const email = await startupStage("EMAIL_CONFIG", validateEmailVerificationConfiguration);
    await startupStage("DB_CONFIG", () => {
        if (!/^mongodb(?:\+srv)?:\/\//i.test(process.env.MONGODB_URI || "")) {
            throw new Error("Missing MongoDB connection URI.");
        }
    });
    return { port, host, security, email };
}

async function prepareAuthenticationDatabase({ enabled, accountManagement }) {
    await startupStage("AUTH_INDEXES", async () => {
        await User.createIndexes();
        await verifyUserEmailIndex();
        await LoginRateLimit.createIndexes();
    });
    if (enabled) {
        await startupStage("OTP_DATABASE", () =>
            verifyOtpDatabaseReadiness(mongoose.connection, {
                accountManagement,
                verifyUserIndex: true,
            })
        );
    }
}

async function startBackend() {
    const { port, host, security, email } = await readStartupConfiguration();
    await startupStage("STORAGE_CONFIG", getUploadDirectory);
    await startupStage("DB_CONNECT", connectDB);
    await prepareAuthenticationDatabase(email);

    const server = http.createServer(createApp());
    const io = new Server(server, socketOptions(security));
    setupSocket(io, security);
    await startupStage(
        "HTTP_LISTEN",
        () =>
            new Promise((resolve, reject) => {
                server.once("error", reject);
                server.listen(port, host, () => {
                    server.removeListener("error", reject);
                    resolve();
                });
            })
    );
    setIO(io);
    console.log(`Server running on port ${port}`);
}

if (require.main === module) {
    startBackend().catch(async (error) => {
        const code = Object.hasOwn(startupMessages, error.code) ? error.code : "UNKNOWN";
        const message = startupMessages[code] || "Check the backend configuration.";
        console.error(`Backend startup failed [${code}]. ${message}`);
        await mongoose.disconnect().catch(() => {});
        process.exitCode = 1;
    });
}

module.exports = { readStartupConfiguration, prepareAuthenticationDatabase };

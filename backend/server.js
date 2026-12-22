// --------------------------------Main thing of the File is to Start Express Server-----------------------------------

require("dotenv").config(); //Loads the Environment Variable

const connectDB = require("./config/db");
const { createApp } = require("./app");
const http = require("http");
const { Server } = require("socket.io");
const setupSocket = require("./socket/socket");
const { setIO } = require("./utils/socket");
const { verifyEmailVerificationReadiness } = require("./config/otpReadiness");
const { readSecurityConfig, socketOptions } = require("./config/security");
const { getJwtSecret, readJwtSettings } = require("./services/authTokens");
const { readLoginLimits } = require("./services/loginRateLimit");
const LoginRateLimit = require("./models/LoginRateLimit");

const start = async () => {
    getJwtSecret();
    readJwtSettings();
    readLoginLimits();
    const security = readSecurityConfig();
    const app = createApp();
    const PORT = process.env.PORT || 5000;
    const server = http.createServer(app);
    const io = new Server(server, socketOptions(security));
    setupSocket(io, security);
    setIO(io);

    await connectDB();
    await LoginRateLimit.createIndexes();
    await verifyEmailVerificationReadiness();
    server.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
    });
};

start().catch(() => {
    console.error("Backend startup failed. Check database and verification configuration.");
    process.exit(1);
});

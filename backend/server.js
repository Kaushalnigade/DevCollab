// --------------------------------Main thing of the File is to Start Express Server-----------------------------------

require("dotenv").config(); //Loads the Environment Variable

const connectDB = require("./config/db");
const { createApp } = require("./app");
const http = require("http");
const { Server } = require("socket.io");
const setupSocket = require("./socket/socket");
const { setIO } = require("./utils/socket");
const { verifyEmailVerificationReadiness } = require("./config/otpReadiness");

const app = createApp();
const PORT = process.env.PORT || 5000;
const server = http.createServer(app);
const allowedOrigins = (process.env.CLIENT_ORIGINS || "http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

const io = new Server(server, {
    cors: {
        origin: allowedOrigins,
        methods: ["GET", "POST"],
    },
});

setupSocket(io);
setIO(io);

const start = async () => {
    await connectDB();
    await verifyEmailVerificationReadiness();
    server.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
    });
};

start().catch(() => {
    console.error("Backend startup failed. Check database and verification configuration.");
    process.exit(1);
});

const express = require("express");
const mongoose = require("mongoose");
const { getUploadDirectory } = require("./config/uploadStorage");
const cors = require("cors");

const aiHistoryRoutes = require("./routes/aiHistoryRoutes");
const configRoutes = require("./routes/configRoutes");
const activityRoutes = require("./routes/activityRoutes");
const authRoutes = require("./routes/authRoutes");
const searchRoutes = require("./routes/searchRoutes");
const analyticsRoutes = require("./routes/analyticsRoutes");
const reviewRoutes = require("./routes/reviewRoutes");
const teamRoutes = require("./routes/teamRoutes");
const invitationRoutes = require("./routes/invitationRoutes");
const projectRoutes = require("./routes/projectRoutes");
const commentRoutes = require("./routes/commentRoutes");
const notificationRoutes = require("./routes/notificationRoutes");
const reviewActivityRoutes = require("./routes/reviewActivityRoutes");
const createAiRouter = require("./routes/aiRoutes");
const createFileRouter = require("./routes/fileRoutes");
const createUploadMiddleware = require("./middleware/uploadMiddleware");
const { readSecurityConfig, originAllowed } = require("./config/security");

const createApp = ({ testConfig } = {}) => {
    if (process.env.DEVCOLLAB_TEST_MODE === "1" && !testConfig) {
        throw new Error("Integration test configuration is required in test mode");
    }
    if (testConfig) {
        if (process.env.DEVCOLLAB_TEST_MODE !== "1") {
            throw new Error("Integration test mode marker is required");
        }
        if (!testConfig.uploadDirectory || !testConfig.aiReviewService) {
            throw new Error("Integration app requires isolated uploads and an AI mock");
        }
    }

    const app = express();
    app.locals.uploadDirectory = testConfig?.uploadDirectory ?? getUploadDirectory();
    const security = readSecurityConfig();
    const allowedOrigins = testConfig?.allowedOrigins || security.origins;
    app.disable("x-powered-by");
    app.set("trust proxy", security.proxies.length ? security.proxies : false);
    app.use((req, res, next) => {
        res.set({
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "DENY",
            "Referrer-Policy": "no-referrer",
            "Content-Security-Policy":
                "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
            "Cross-Origin-Resource-Policy": "cross-origin",
        });
        if (security.hsts && req.secure) res.set("Strict-Transport-Security", "max-age=31536000");
        if (!originAllowed(allowedOrigins, req.headers.origin)) {
            return res.status(403).json({ message: "Origin not allowed." });
        }
        return next();
    });
    app.use(
        cors({
            origin: allowedOrigins,
            methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
            allowedHeaders: ["Authorization", "Content-Type"],
            exposedHeaders: ["Retry-After"],
        })
    );
    app.use("/api/auth", express.json({ limit: security.authBytes }));
    app.use(express.json({ limit: security.jsonBytes }));
    app.use("/api/ai/history", aiHistoryRoutes);
    app.use("/api/auth", authRoutes);
    app.use("/api/search", searchRoutes);
    app.use("/api/analytics", analyticsRoutes);
    app.use("/api/teams", teamRoutes);
    app.use("/api/activities", activityRoutes);
    app.use("/api/invitations", invitationRoutes);
    app.use("/api/reviews", reviewRoutes);
    app.use("/api/projects", projectRoutes);
    app.use(
        "/api/files",
        createFileRouter({
            uploadMiddleware: createUploadMiddleware({
                uploadDirectory: app.locals.uploadDirectory,
            }),
        })
    );
    app.use(
        "/api/ai",
        createAiRouter({
            testMode: Boolean(testConfig),
            aiReviewService: testConfig?.aiReviewService,
            notifyProjectMembers: testConfig?.notifyProjectMembers,
            emitToReview: testConfig?.emitToReview,
        })
    );
    app.use("/api/config", configRoutes);
    app.use("/api/comments", commentRoutes);
    app.use("/api/notifications", notificationRoutes);
    app.use("/api/reviews", reviewActivityRoutes);

    app.get("/healthz", async (_req, res) => {
        res.set("Cache-Control", "no-store");
        try {
            if (mongoose.connection.readyState !== 1) {
                return res.status(503).json({ status: "unavailable" });
            }
            await mongoose.connection.db.command({ ping: 1 }, { timeoutMS: 2000 });
            return res.json({ status: "ok" });
        } catch {
            return res.status(503).json({ status: "unavailable" });
        }
    });

    app.get("/", (_req, res) => {
        res.send("DevCollab Backend Running");
    });

    app.use((error, _req, res, next) => {
        if (res.headersSent) return next(error);
        if (error.type === "entity.too.large") {
            return res.status(413).json({ message: "Request body is too large." });
        }
        if (error.status === 415) {
            return res.status(415).json({ message: "Unsupported request encoding." });
        }
        if (error.type === "entity.parse.failed") {
            return res.status(400).json({ message: "Invalid JSON request." });
        }
        if (error.code === "LIMIT_FILE_SIZE") {
            return res.status(413).json({ message: "Each source file must be 1 MB or smaller" });
        }
        if (
            [
                "LIMIT_FIELD_COUNT",
                "LIMIT_FIELD_VALUE",
                "LIMIT_FILE_COUNT",
                "LIMIT_UNEXPECTED_FILE",
            ].includes(error.code)
        ) {
            return res.status(400).json({ message: "Invalid file upload form." });
        }
        if (error.message === "Unsupported source file type") {
            return res.status(400).json({ message: error.message });
        }
        console.error("Request failed.");
        return res.status(500).json({ message: "An unexpected server error occurred" });
    });

    return app;
};

module.exports = { createApp };

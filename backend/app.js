const express = require("express");
const cors = require("cors");

const aiHistoryRoutes = require("./routes/aiHistoryRoutes");
const configRoutes = require("./routes/configRoutes");
const activityRoutes = require("./routes/activityRoutes");
const authRoutes = require("./routes/authRoutes");
const searchRoutes = require("./routes/searchRoutes");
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

const getAllowedOrigins = () =>
    (process.env.CLIENT_ORIGINS || "http://localhost:5173")
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean);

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
    const allowedOrigins = testConfig?.allowedOrigins || getAllowedOrigins();

    app.use(express.json());
    app.use(cors({ origin: allowedOrigins }));
    app.use("/api/ai/history", aiHistoryRoutes);
    app.use("/api/auth", authRoutes);
    app.use("/api/search", searchRoutes);
    app.use("/api/teams", teamRoutes);
    app.use("/api/activities", activityRoutes);
    app.use("/api/invitations", invitationRoutes);
    app.use("/api/reviews", reviewRoutes);
    app.use("/api/projects", projectRoutes);
    app.use(
        "/api/files",
        createFileRouter({
            uploadMiddleware: createUploadMiddleware({
                uploadDirectory: testConfig?.uploadDirectory,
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

    app.get("/", (_req, res) => {
        res.send("DevCollab Backend Running");
    });

    app.use((error, _req, res, next) => {
        if (res.headersSent) return next(error);
        if (error.type === "entity.parse.failed") {
            return res.status(400).json({ message: "Invalid JSON request." });
        }
        if (error.code === "LIMIT_FILE_SIZE") {
            return res.status(413).json({ message: "Each source file must be 1 MB or smaller" });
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

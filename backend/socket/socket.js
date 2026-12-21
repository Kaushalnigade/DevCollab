const { verifyAccessToken, isAuthorizedUser } = require("../services/authTokens");
const mongoose = require("mongoose");
const User = require("../models/User");
const Project = require("../models/Project");
const Review = require("../models/Review");
const { isProjectMember } = require("../utils/projectAccess");
const { userRoom, projectRoom, reviewRoom } = require("../utils/socketRooms");
const { isSocketUserActive, emitToProject } = require("../utils/socket");

const setupSocket = (io) => {
    io.use(async (socket, next) => {
        const authorization = socket.handshake.headers.authorization || "";
        const token = socket.handshake.auth?.token || authorization.replace(/^Bearer\s+/i, "");
        if (!token) return next(new Error("Authentication required"));

        try {
            const decoded = verifyAccessToken(token);
            const user = await User.findById(decoded.id).select("_id emailVerifiedAt tokenVersion");
            if (!isAuthorizedUser(user, decoded)) return next(new Error("Not authorized"));
            socket.data.userId = user._id.toString();
            socket.data.authClaims = decoded;
            return next();
        } catch {
            return next(new Error("Not authorized"));
        }
    });

    io.on("connection", (socket) => {
        const userId = socket.data.userId;
        socket.join(userRoom(userId));

        socket.on("joinProject", async (projectId) => {
            if (!mongoose.Types.ObjectId.isValid(projectId)) return;
            try {
                if (!(await isSocketUserActive(socket))) return;

                const project = await Project.findById(projectId);
                if (project && (await isProjectMember(project, userId))) {
                    socket.join(projectRoom(project._id));
                }
            } catch (error) {
                console.error("Project socket authorization failed:", error.message);
            }
        });

        socket.on("leaveProject", (projectId) => {
            if (mongoose.Types.ObjectId.isValid(projectId)) socket.leave(projectRoom(projectId));
        });

        socket.on("joinReview", async (reviewId) => {
            if (!mongoose.Types.ObjectId.isValid(reviewId)) return;
            try {
                if (!(await isSocketUserActive(socket))) return;

                const review = await Review.findById(reviewId).select("project");
                if (!review) return;
                const project = await Project.findById(review.project);
                if (project && (await isProjectMember(project, userId))) {
                    socket.join(reviewRoom(review._id));
                }
            } catch (error) {
                console.error("Review socket authorization failed:", error.message);
            }
        });

        socket.on("leaveReview", (reviewId) => {
            if (mongoose.Types.ObjectId.isValid(reviewId)) socket.leave(reviewRoom(reviewId));
        });

        socket.on("sendMessage", async (payload = {}) => {
            const { projectId, data } = payload || {};
            if (
                !mongoose.Types.ObjectId.isValid(projectId) ||
                !socket.rooms.has(projectRoom(projectId))
            )
                return;

            try {
                if (!(await isSocketUserActive(socket))) return;

                const project = await Project.findById(projectId);
                if (!project || !(await isProjectMember(project, userId))) {
                    await socket.leave(projectRoom(projectId));
                    return;
                }

                await emitToProject(projectId, "receiveMessage", data);
            } catch (error) {
                console.error("Project message authorization failed:", error.message);
            }
        });
    });
};

module.exports = setupSocket;

const { verifyAccessToken, isAuthorizedUser } = require("../services/authTokens");
const User = require("../models/User");
const Project = require("../models/Project");
const Review = require("../models/Review");
const { isProjectMember } = require("../utils/projectAccess");
const { userRoom, projectRoom, reviewRoom } = require("../utils/socketRooms");
const { isSocketUserActive, emitToProject } = require("../utils/socket");
const { readSecurityConfig, originAllowed } = require("../config/security");

const isId = (value) => typeof value === "string" && /^[a-f\d]{24}$/i.test(value);

function validMessage(payload) {
    if (
        !payload ||
        typeof payload !== "object" ||
        Array.isArray(payload) ||
        !Object.keys(payload).every((key) => key === "projectId" || key === "data")
    )
        return false;
    const { data } = payload;
    return (
        isId(payload.projectId) &&
        data &&
        typeof data === "object" &&
        Object.keys(data).length === 1 &&
        typeof data.text === "string" &&
        data.text.trim() &&
        Buffer.byteLength(data.text) <= 8192
    );
}

const setupSocket = (io, security = readSecurityConfig()) => {
    io.use(async (socket, next) => {
        if (!originAllowed(security.origins, socket.handshake.headers.origin)) {
            return next(new Error("Not authorized"));
        }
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
        const expiresIn = Math.max(0, socket.data.authClaims.exp * 1000 - Date.now());
        const expires = setTimeout(() => socket.disconnect(true), expiresIn);
        expires.unref();
        socket.once("disconnect", () => clearTimeout(expires));

        let windowStarted = Date.now();
        let events = 0;
        socket.use((_packet, next) => {
            const now = Date.now();
            if (now - windowStarted >= 10000) {
                windowStarted = now;
                events = 0;
            }
            if (++events <= security.socketEvents) next();
        });

        const joining = new Map();
        socket.on("joinProject", async (projectId) => {
            if (!isId(projectId)) return;
            const room = projectRoom(projectId.toLowerCase());
            if (joining.has(room) || socket.rooms.has(room)) return;
            const attempt = Symbol();
            joining.set(room, attempt);
            try {
                if (!(await isSocketUserActive(socket))) return;

                const project = await Project.findById(projectId);
                if (
                    project &&
                    (await isProjectMember(project, userId)) &&
                    joining.get(room) === attempt
                ) {
                    socket.join(room);
                }
            } catch {
                console.error("Project socket authorization failed.");
            } finally {
                if (joining.get(room) === attempt) joining.delete(room);
            }
        });

        socket.on("leaveProject", (projectId) => {
            if (!isId(projectId)) return;
            const room = projectRoom(projectId.toLowerCase());
            joining.delete(room);
            socket.leave(room);
        });

        socket.on("joinReview", async (reviewId) => {
            if (!isId(reviewId)) return;
            const room = reviewRoom(reviewId.toLowerCase());
            if (joining.has(room) || socket.rooms.has(room)) return;
            const attempt = Symbol();
            joining.set(room, attempt);
            try {
                if (!(await isSocketUserActive(socket))) return;

                const review = await Review.findById(reviewId).select("project");
                if (!review) return;
                const project = await Project.findById(review.project);
                if (
                    project &&
                    (await isProjectMember(project, userId)) &&
                    joining.get(room) === attempt
                ) {
                    socket.join(room);
                }
            } catch {
                console.error("Review socket authorization failed.");
            } finally {
                if (joining.get(room) === attempt) joining.delete(room);
            }
        });

        socket.on("leaveReview", (reviewId) => {
            if (!isId(reviewId)) return;
            const room = reviewRoom(reviewId.toLowerCase());
            joining.delete(room);
            socket.leave(room);
        });

        socket.on("sendMessage", async (payload) => {
            if (!validMessage(payload)) return;
            const projectId = payload.projectId.toLowerCase();
            if (!socket.rooms.has(projectRoom(projectId))) return;

            try {
                if (!(await isSocketUserActive(socket))) return;

                const project = await Project.findById(projectId);
                if (!project || !(await isProjectMember(project, userId))) {
                    await socket.leave(projectRoom(projectId));
                    return;
                }

                await emitToProject(projectId, "receiveMessage", { text: payload.data.text });
            } catch {
                console.error("Project message authorization failed.");
            }
        });
    });
};

module.exports = setupSocket;

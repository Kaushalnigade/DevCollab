let io;

const { userRoom, projectRoom, reviewRoom } = require("./socketRooms");
const User = require("../models/User");
const Project = require("../models/Project");
const Review = require("../models/Review");
const { isProjectMember } = require("./projectAccess");
const { isAuthorizedUser } = require("../services/authTokens");

const setIO = (socketIO) => {
    io = socketIO;
};

const getIO = () => {
    return io;
};

const disconnectUserSockets = (userId) => {
    if (!io || !userId) return;

    // Every authenticated connection joins this room, covering all tabs/devices.
    try {
        io.in(userRoom(userId)).disconnectSockets(true);
    } catch (error) {
        console.error("Could not disconnect account sockets:", error.message);
    }
};

const isSocketUserActive = async (socket) => {
    const userId = socket.data?.userId;
    if (!userId) return false;

    const claims = socket.data?.authClaims;
    const user = await User.findById(userId).select("_id emailVerifiedAt tokenVersion");
    if (
        !claims ||
        (claims.exp && claims.exp * 1000 <= Date.now()) ||
        !isAuthorizedUser(user, claims)
    ) {
        socket.disconnect(true);
        return false;
    }

    return true;
};

const emitToUser = async (userId, event, payload) => {
    if (!io) return;
    const sockets = await io.in(userRoom(userId)).fetchSockets();
    await Promise.all(
        sockets.map(async (socket) => {
            try {
                if (await isSocketUserActive(socket)) socket.emit(event, payload);
            } catch {
                socket.disconnect(true);
            }
        })
    );
};

const leaveRoom = async (socket, room) => {
    try {
        await socket.leave(room);
    } catch {
        // A socket may disconnect while its authorization is being checked.
    }
};

const emitToAuthorizedRoom = async ({ room, projectId, event, payload }) => {
    if (!io) return;

    try {
        const project = await Project.findById(projectId);
        if (!project) return;

        const sockets = await io.in(room).fetchSockets();
        await Promise.all(
            sockets.map(async (socket) => {
                try {
                    if (!(await isSocketUserActive(socket))) return;

                    if (!(await isProjectMember(project, socket.data.userId))) {
                        await leaveRoom(socket, room);
                        return;
                    }

                    socket.emit(event, payload);
                } catch (error) {
                    console.error("Socket event authorization failed:", error.message);
                    await leaveRoom(socket, room);
                }
            })
        );
    } catch (error) {
        console.error("Could not deliver authorized socket event:", error.message);
    }
};

const emitToProject = (projectId, event, payload) =>
    emitToAuthorizedRoom({
        room: projectRoom(projectId),
        projectId,
        event,
        payload,
    });

const emitToReview = async (reviewId, event, payload) => {
    if (!io) return;

    try {
        const review = await Review.findById(reviewId).select("project");
        if (!review) return;

        return await emitToAuthorizedRoom({
            room: reviewRoom(reviewId),
            projectId: review.project,
            event,
            payload,
        });
    } catch (error) {
        console.error("Could not resolve authorized review event:", error.message);
    }
};

module.exports = {
    setIO,
    getIO,
    disconnectUserSockets,
    isSocketUserActive,
    emitToUser,
    emitToProject,
    emitToReview,
};

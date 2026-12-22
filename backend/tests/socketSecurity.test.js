const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const { Server } = require("socket.io");
const { io: createClient } = require("socket.io-client");

const User = require("../models/User");
const Project = require("../models/Project");
const Review = require("../models/Review");
const Team = require("../models/Team");
const setupSocket = require("../socket/socket");
const socketUtils = require("../utils/socket");
const { projectRoom } = require("../utils/socketRooms");
const { readSecurityConfig, socketOptions } = require("../config/security");

const pause = (duration = 100) => new Promise((resolve) => setTimeout(resolve, duration));

const waitFor = async (predicate, message) => {
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline) {
        if (await predicate()) return;
        await pause(20);
    }
    assert.fail(message);
};

const connectClient = (url, token) =>
    new Promise((resolve, reject) => {
        const socket = createClient(url, {
            auth: { token },
            reconnection: false,
            timeout: 2000,
        });
        socket.once("connect", () => resolve(socket));
        socket.once("connect_error", reject);
    });

const expectNoEvent = async (socket, eventName, action) => {
    let received = false;
    const listener = () => {
        received = true;
    };
    socket.on(eventName, listener);
    await action();
    await pause(150);
    socket.off(eventName, listener);
    assert.equal(received, false, `unexpected ${eventName} event`);
};

test("socket authentication, room authorization, event delivery, and account disconnect", async (t) => {
    const secret = "isolated-socket-security-test-secret";
    const priorSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = secret;

    const userIds = [
        new mongoose.Types.ObjectId().toString(),
        new mongoose.Types.ObjectId().toString(),
        new mongoose.Types.ObjectId().toString(),
        new mongoose.Types.ObjectId().toString(),
    ];
    const [firstUserId, secondUserId, outsiderUserId, deletedUserId] = userIds;
    const activeUsers = new Set(userIds.slice(0, 3));
    const projectId = new mongoose.Types.ObjectId();
    const reviewId = new mongoose.Types.ObjectId();
    const teamId = new mongoose.Types.ObjectId();
    const secondTeamId = new mongoose.Types.ObjectId();
    const memberships = new Map([
        [String(teamId), new Set([firstUserId, secondUserId])],
        [String(secondTeamId), new Set([firstUserId])],
    ]);
    const project = { _id: projectId, team: teamId, teams: [teamId, secondTeamId] };
    const review = { _id: reviewId, project: projectId };

    t.mock.method(User, "findById", (userId) => ({
        select: async () => (activeUsers.has(String(userId)) ? { _id: userId } : null),
    }));
    t.mock.method(User, "exists", async ({ _id: userId }) =>
        activeUsers.has(String(userId)) ? { _id: userId } : null
    );
    t.mock.method(Project, "findById", async (id) =>
        String(id) === String(projectId) ? project : null
    );
    t.mock.method(Review, "findById", () => ({ select: async () => review }));
    t.mock.method(Team, "findById", (id) => ({
        select: async () => ({
            _id: id,
            createdBy: null,
            members: [...(memberships.get(String(id)) || [])],
        }),
    }));

    const httpServer = http.createServer();
    const security = { ...readSecurityConfig({}), socketEvents: 16, socketBytes: 16384 };
    const io = new Server(httpServer, socketOptions(security));
    setupSocket(io, security);
    socketUtils.setIO(io);
    await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));

    const clients = [];
    const clientFor = async (userId) => {
        const client = await connectClient(
            `http://127.0.0.1:${httpServer.address().port}`,
            jwt.sign({ id: userId }, secret, { expiresIn: "5m" })
        );
        clients.push(client);
        return client;
    };

    t.after(async () => {
        for (const client of clients) client.disconnect();
        socketUtils.setIO(undefined);
        await new Promise((resolve) => io.close(resolve));
        if (priorSecret === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = priorSecret;
    });

    const firstTab = await clientFor(firstUserId);
    const secondTab = await clientFor(firstUserId);
    const authorizedPeer = await clientFor(secondUserId);
    const outsider = await clientFor(outsiderUserId);

    firstTab.emit("joinProject", String(projectId));
    secondTab.emit("joinProject", String(projectId));
    authorizedPeer.emit("joinProject", String(projectId));
    outsider.emit("joinProject", String(projectId));
    firstTab.emit("joinReview", String(reviewId));
    authorizedPeer.emit("joinReview", String(reviewId));

    await waitFor(async () => {
        const sockets = await io.in(projectRoom(projectId)).fetchSockets();
        return sockets.length === 3;
    }, "authorized project sockets did not join the room");

    const reviewEvents = [
        ["reviewStatusUpdated", { status: "Approved" }],
        ["newComment", { content: "Looks good" }],
        ["aiReviewCompleted", { summary: "No issues found" }],
    ];
    for (const [eventName, payload] of reviewEvents) {
        const eventForFirst = new Promise((resolve) => firstTab.once(eventName, resolve));
        const eventForPeer = new Promise((resolve) => authorizedPeer.once(eventName, resolve));
        await socketUtils.emitToReview(reviewId, eventName, payload);
        assert.deepEqual(await eventForFirst, payload);
        assert.deepEqual(await eventForPeer, payload);
    }

    await expectNoEvent(authorizedPeer, "receiveMessage", async () => {
        outsider.emit("sendMessage", {
            projectId: String(projectId),
            data: { text: "unauthorized" },
        });
    });

    memberships.get(String(teamId)).delete(firstUserId);
    const messageForPeer = new Promise((resolve) => authorizedPeer.once("receiveMessage", resolve));
    firstTab.emit("sendMessage", {
        projectId: String(projectId),
        data: { text: "still a member through the second team" },
    });
    assert.deepEqual(await messageForPeer, { text: "still a member through the second team" });

    memberships.get(String(secondTeamId)).delete(firstUserId);
    await expectNoEvent(authorizedPeer, "receiveMessage", async () => {
        firstTab.emit("sendMessage", {
            projectId: String(projectId),
            data: { text: "membership removed" },
        });
    });

    const peerCommentEvent = new Promise((resolve) => authorizedPeer.once("newComment", resolve));
    await expectNoEvent(firstTab, "newComment", async () => {
        await socketUtils.emitToReview(reviewId, "newComment", {
            content: "Authorized member only",
        });
        assert.deepEqual(await peerCommentEvent, { content: "Authorized member only" });
    });

    const peerFileEvent = new Promise((resolve) => authorizedPeer.once("fileUploaded", resolve));
    await expectNoEvent(firstTab, "fileUploaded", async () => {
        await socketUtils.emitToProject(projectId, "fileUploaded", { fileName: "example.js" });
        assert.deepEqual(await peerFileEvent, { fileName: "example.js" });
    });

    await waitFor(async () => {
        const sockets = await io.in(projectRoom(projectId)).fetchSockets();
        return sockets.every((socket) => socket.data.userId !== firstUserId);
    }, "revoked project socket remained in the project room");

    activeUsers.delete(firstUserId);
    socketUtils.disconnectUserSockets(firstUserId);
    await waitFor(
        () => !firstTab.connected && !secondTab.connected,
        "all tabs for the deleted user were not disconnected"
    );
    assert.equal(authorizedPeer.connected, true, "an authorized peer should remain connected");

    const oldTokenSocket = createClient(`http://127.0.0.1:${httpServer.address().port}`, {
        auth: { token: jwt.sign({ id: firstUserId }, secret, { expiresIn: "5m" }) },
        reconnection: false,
        timeout: 2000,
    });
    const connectionError = await new Promise((resolve) =>
        oldTokenSocket.once("connect_error", resolve)
    );
    assert.match(connectionError.message, /not authorized/i);
    oldTokenSocket.disconnect();

    await t.test("malformed messages cannot supply sender identity or oversized text", async () => {
        await expectNoEvent(authorizedPeer, "receiveMessage", async () => {
            authorizedPeer.emit("sendMessage", {
                projectId: String(projectId),
                data: { text: "fixture", userId: firstUserId },
            });
            authorizedPeer.emit("sendMessage", {
                projectId: String(projectId),
                data: { text: "x".repeat(8193) },
            });
            authorizedPeer.emit("sendMessage", []);
        });
    });

    await t.test("the event budget caps delivery on a connection", async () => {
        const peer = await clientFor(secondUserId);
        peer.emit("joinProject", String(projectId));
        await waitFor(
            async () => (await io.in(projectRoom(projectId)).fetchSockets()).length === 2,
            "second peer did not join"
        );
        let received = 0;
        const onMessage = () => {
            received += 1;
        };
        authorizedPeer.on("receiveMessage", onMessage);
        try {
            for (let i = 0; i < 20; i += 1) {
                peer.emit("sendMessage", {
                    projectId: String(projectId),
                    data: { text: "fixture" },
                });
            }
            await waitFor(() => received >= 15, "valid messages were not delivered");
            await pause(150);
            assert.equal(received, 15);
        } finally {
            authorizedPeer.off("receiveMessage", onMessage);
        }
    });

    await t.test(
        "Socket.IO closes a connection that exceeds the transport payload limit",
        async () => {
            const client = await clientFor(secondUserId);
            const disconnected = new Promise((resolve) => client.once("disconnect", resolve));
            client.emit("sendMessage", {
                projectId: String(projectId),
                data: { text: "x".repeat(17000) },
            });
            await disconnected;
            assert.equal(client.connected, false);
        }
    );
});

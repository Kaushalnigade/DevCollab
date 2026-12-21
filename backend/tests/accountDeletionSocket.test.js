const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const bcrypt = require("bcryptjs");
const User = require("../models/User");
const Team = require("../models/Team");
const Project = require("../models/Project");
const Invitation = require("../models/Invitation");
const Notification = require("../models/Notification");
const OtpVerificationSession = require("../models/OtpVerificationSession");
const OtpRegistrationCredential = require("../models/OtpRegistrationCredential");
const socketUtils = require("../utils/socket");
const { deleteMyAccount } = require("../controllers/accountController");

const createResponse = () => ({
    statusCode: 200,
    body: undefined,
    status(code) {
        this.statusCode = code;
        return this;
    },
    json(body) {
        this.body = body;
        return this;
    },
});

const configureEmptyDeletionTransaction = (t, userId, session) => {
    t.mock.method(User, "findById", () => ({
        select: async () => ({ password: "stored-password-hash", email: "test@example.test" }),
    }));
    t.mock.method(User, "find", () => ({
        select: () => ({ session: async () => [] }),
    }));
    t.mock.method(Team, "find", () => ({ session: async () => [] }));
    t.mock.method(Project, "find", () => ({ session: async () => [] }));
    t.mock.method(Team, "updateMany", async () => ({ modifiedCount: 0 }));
    t.mock.method(Invitation, "deleteMany", async () => ({ deletedCount: 0 }));
    t.mock.method(Notification, "deleteMany", async () => ({ deletedCount: 0 }));
    t.mock.method(OtpVerificationSession, "deleteMany", async () => ({ deletedCount: 0 }));
    t.mock.method(OtpRegistrationCredential, "deleteMany", async () => ({ deletedCount: 0 }));
    t.mock.method(User, "deleteOne", async () => ({ deletedCount: 1, userId }));
};

test("disconnects user sockets only after the deletion transaction commits", async (t) => {
    const userId = new mongoose.Types.ObjectId();
    let transactionCommitted = false;
    let sessionClosed = false;
    const session = {
        async withTransaction(callback) {
            await callback();
            transactionCommitted = true;
        },
        async endSession() {
            sessionClosed = true;
        },
    };
    configureEmptyDeletionTransaction(t, userId, session);
    t.mock.method(bcrypt, "compare", async () => true);
    t.mock.method(mongoose, "startSession", async () => session);

    const disconnected = [];
    t.mock.method(socketUtils, "disconnectUserSockets", (deletedUserId) => {
        assert.equal(transactionCommitted, true, "disconnect must follow transaction commit");
        disconnected.push(String(deletedUserId));
    });

    const response = createResponse();
    await deleteMyAccount(
        {
            body: { currentPassword: "correct password" },
            user: { _id: userId },
        },
        response
    );

    assert.equal(response.statusCode, 200);
    assert.deepEqual(disconnected, [String(userId)]);
    assert.equal(sessionClosed, true);
});

test("an incorrect password does not start deletion or disconnect sockets", async (t) => {
    const userId = new mongoose.Types.ObjectId();
    t.mock.method(User, "findById", () => ({
        select: async () => ({ password: "stored-password-hash" }),
    }));
    t.mock.method(bcrypt, "compare", async () => false);
    const startSession = t.mock.method(mongoose, "startSession", async () => {
        assert.fail("session should not start for an incorrect password");
    });
    const disconnect = t.mock.method(socketUtils, "disconnectUserSockets", () => {});

    const response = createResponse();
    await deleteMyAccount(
        {
            body: { currentPassword: "incorrect password" },
            user: { _id: userId },
        },
        response
    );

    assert.equal(response.statusCode, 401);
    assert.equal(startSession.mock.callCount(), 0);
    assert.equal(disconnect.mock.callCount(), 0);
});

test("a failed deletion transaction leaves sockets connected", async (t) => {
    const userId = new mongoose.Types.ObjectId();
    let sessionClosed = false;
    const session = {
        async withTransaction() {
            throw new Error("simulated transaction failure");
        },
        async endSession() {
            sessionClosed = true;
        },
    };
    t.mock.method(User, "findById", () => ({
        select: async () => ({ password: "stored-password-hash" }),
    }));
    t.mock.method(bcrypt, "compare", async () => true);
    t.mock.method(mongoose, "startSession", async () => session);
    const disconnect = t.mock.method(socketUtils, "disconnectUserSockets", () => {});
    t.mock.method(console, "error", () => {});

    const response = createResponse();
    await deleteMyAccount(
        {
            body: { currentPassword: "correct password" },
            user: { _id: userId },
        },
        response
    );

    assert.equal(response.statusCode, 500);
    assert.equal(disconnect.mock.callCount(), 0);
    assert.equal(sessionClosed, true);
});

const test = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const request = require("supertest");
const { createTestContext } = require("./support/testContext");
const { startSocketTestServer } = require("./support/socketServer");
const { createOtpService } = require("../services/otpService");
const { issueAccessToken } = require("../services/authTokens");
const {
    verifyOtpDatabaseReadiness,
    verifyEmailVerificationReadiness,
} = require("../config/otpReadiness");
const { emitToUser, emitToProject, getIO } = require("../utils/socket");
const { projectRoom } = require("../utils/socketRooms");
const User = require("../models/User");
const Session = require("../models/OtpVerificationSession");
const Credential = require("../models/OtpRegistrationCredential");
const Team = require("../models/Team");
const Project = require("../models/Project");
const { prepareAuthenticationDatabase } = require("../server");

test("email verification authentication integration", { timeout: 240000 }, async (t) => {
    const context = await createTestContext();
    t.after(() => context.close());
    await context.connectDatabase();
    process.env.EMAIL_VERIFICATION_ENABLED = "true";
    let time = Date.now();
    const messages = [];
    const settings = {
        OTP_HMAC_SECRET: "synthetic-integration-secret-with-32-bytes",
        OTP_SESSIONS_PER_IP_PER_HOUR: "100",
        OTP_EMAIL_SENDS_PER_DAY: "1000",
    };
    const service = createOtpService({
        env: settings,
        now: () => new Date(time),
        sendVerificationEmail: async (message) => {
            messages.push(message);
        },
    });
    context.app.locals.otpService = service;
    const post = (path, body) =>
        request(context.app)
            .post("/api/auth" + path)
            .send(body);
    const register = (email) => post("/register", { email });
    const confirm = (verificationId, otp = messages.at(-1).otp) =>
        post("/verification/confirm", { verificationId, otp });
    const complete = (registrationCredential, overrides = {}) =>
        post("/register/complete", {
            registrationCredential,
            name: " Test User ",
            password: " pass word ",
            confirmPassword: " pass word ",
            ...overrides,
        });
    const login = (email, password) => post("/login", { email, password });
    const expect = (response, status) => {
        assert.equal(response.status, status, JSON.stringify(response.body));
        return response.body;
    };
    const profile = (token) =>
        request(context.app)
            .get("/api/auth/me")
            .set("Authorization", "Bearer " + token);

    await t.test("indexes and transactions are ready in the isolated replica set", async () => {
        await verifyOtpDatabaseReadiness();
        // These synthetic settings validate configuration without creating an SMTP transport.
        process.env.OTP_HMAC_SECRET = settings.OTP_HMAC_SECRET;
        process.env.SMTP_HOST = "smtp.gmail.com";
        process.env.SMTP_PORT = "587";
        process.env.SMTP_USER = "sender@example.test";
        process.env.SMTP_FROM = "sender@example.test";
        process.env.SMTP_APP_PASSWORD = "a1b2c3d4e5f6g7h8";
        await verifyEmailVerificationReadiness();
        process.env.SMTP_PORT = "invalid";
        await assert.rejects(verifyEmailVerificationReadiness());
        process.env.SMTP_PORT = "587";
    });

    await t.test(
        "database startup allows disabled OTP and rejects missing OTP collections when enabled",
        async () => {
            await Session.collection.drop();
            try {
                await prepareAuthenticationDatabase({ enabled: false, accountManagement: false });
                await assert.rejects(
                    prepareAuthenticationDatabase({ enabled: true, accountManagement: false }),
                    { code: "OTP_DATABASE" }
                );
            } finally {
                await Session.createCollection();
                await Session.createIndexes();
            }
            await prepareAuthenticationDatabase({ enabled: true, accountManagement: false });
            await prepareAuthenticationDatabase({ enabled: true, accountManagement: true });
        }
    );

    await t.test(
        "registration verifies email before creating a user and consumes once",
        async () => {
            const email = "new@example.test";
            expect(await post("/register", { email, password: "password" }), 400);
            expect(await register("invalid"), 400);
            const started = expect(await register(" NEW@example.test "), 202);
            assert.equal(await User.countDocuments({ email }), 0);
            expect(await confirm(started.verificationId, "bad"), 400);
            const wrong = messages.at(-1).otp === "000000" ? "111111" : "000000";
            expect(await confirm(started.verificationId, wrong), 400);
            const verified = expect(await confirm(started.verificationId), 200);
            expect(await confirm(started.verificationId), 400);
            expect(
                await complete(verified.registrationCredential, { confirmPassword: "different" }),
                400
            );
            const results = await Promise.all([
                complete(verified.registrationCredential),
                complete(verified.registrationCredential),
            ]);
            assert.deepEqual(results.map((r) => r.status).sort(), [201, 400]);
            assert.equal(await User.countDocuments({ email }), 1);
            const created = await User.findOne({ email });
            assert.ok(created.emailVerifiedAt);
            expect(await complete(verified.registrationCredential), 400);
            expect(await register(email), 409);
            const loggedIn = expect(await login(email, " pass word "), 200);
            expect(await profile(loggedIn.token), 200);
            expect(await profile(started.verificationId), 401);
            expect(await profile(verified.registrationCredential), 401);
            const safe = expect(await profile(loggedIn.token), 200);
            assert.equal(Object.hasOwn(safe, "password"), false);
            assert.equal(Object.hasOwn(safe, "tokenVersion"), false);
        }
    );

    await t.test(
        "legacy login requires the password before OTP and revokes pre-verification tokens",
        async () => {
            const email = "legacy@example.test";
            const user = await User.create({
                name: "Legacy",
                email,
                password: await bcrypt.hash("password1", 10),
            });
            const team = await Team.create({
                name: "Existing team",
                createdBy: user._id,
                members: [user._id],
            });
            const oldToken = jwt.sign({ id: user._id }, process.env.JWT_SECRET, {
                expiresIn: "1h",
            });
            const before = messages.length;
            expect(await login(email, "incorrect"), 400);
            assert.equal(messages.length, before);
            expect(await profile(oldToken), 401);
            const started = expect(await login(email, "password1"), 202);
            assert.equal(Object.hasOwn(started, "token"), false);
            const results = await Promise.all([
                confirm(started.verificationId),
                confirm(started.verificationId),
            ]);
            assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
            const token = results.find((r) => r.status === 200).body.token;
            expect(await profile(token), 200);
            expect(await profile(oldToken), 401);
            assert.ok(await Team.exists({ _id: team._id, createdBy: user._id }));
            assert.ok((await User.findById(user._id)).emailVerifiedAt);
            const count = messages.length;
            expect(await login(email, "password1"), 200);
            assert.equal(messages.length, count);
            const update = await request(context.app)
                .patch("/api/auth/me")
                .set("Authorization", "Bearer " + token)
                .send({ email: "other@example.test" });
            expect(update, 400);
            const changed = await request(context.app)
                .patch("/api/auth/me")
                .set("Authorization", "Bearer " + token)
                .send({ name: "Updated", emailVerifiedAt: null, tokenVersion: 999 });
            expect(changed, 400);
            expect(
                await request(context.app)
                    .patch("/api/auth/me")
                    .set("Authorization", "Bearer " + token)
                    .send({ name: "Updated" }),
                200
            );
            assert.ok((await User.findById(user._id)).emailVerifiedAt);
        }
    );

    await t.test("changed or deleted account context cannot complete verification", async () => {
        const email = "changed@example.test";
        const user = await User.create({
            name: "Changed",
            email,
            password: await bcrypt.hash("password1", 10),
        });
        const started = expect(await login(email, "password1"), 202);
        await User.updateOne({ _id: user._id }, { password: await bcrypt.hash("password2", 10) });
        time += 60_000;
        const sentBefore = messages.length;
        expect(await post("/verification/resend", { verificationId: started.verificationId }), 400);
        assert.equal(messages.length, sentBefore);
        expect(await confirm(started.verificationId), 400);
        assert.equal((await User.findById(user._id)).emailVerifiedAt, null);
        await User.deleteOne({ _id: user._id });
        expect(await confirm(started.verificationId), 400);
    });

    await t.test("resend cooldown, expiration and failed SMTP are enforced", async () => {
        const started = expect(await register("resend@example.test"), 202);
        expect(await post("/verification/resend", { verificationId: started.verificationId }), 429);
        time += 60_000;
        expect(await post("/verification/resend", { verificationId: started.verificationId }), 202);
        time += 11 * 60_000;
        expect(await confirm(started.verificationId), 400);
        const failing = createOtpService({
            env: settings,
            now: () => new Date(time),
            sendVerificationEmail: async () => {
                throw new Error("private provider details");
            },
        });
        context.app.locals.otpService = failing;
        try {
            const failed = await register("failure@example.test");
            expect(failed, 503);
            assert.equal(JSON.stringify(failed.body).includes("private provider"), false);
        } finally {
            context.app.locals.otpService = service;
        }
    });

    await t.test(
        "invalid credentials roll back and deleted account challenges are removed",
        async () => {
            const started = expect(await register("rollback@example.test"), 202);
            const verified = expect(await confirm(started.verificationId), 200);
            const duplicate = await User.create({
                name: "Duplicate",
                email: "rollback@example.test",
                password: await bcrypt.hash("password1", 10),
            });
            expect(await complete(verified.registrationCredential), 409);
            await User.deleteOne({ _id: duplicate._id });
            expect(await complete(verified.registrationCredential), 201);

            const pendingRegistration = expect(await register("delete@example.test"), 202);
            const pendingCredential = expect(
                await confirm(pendingRegistration.verificationId),
                200
            );
            const account = await User.create({
                name: "Delete",
                email: "delete@example.test",
                password: await bcrypt.hash("password1", 10),
            });
            time += 60_000;
            const challenge = expect(await login(account.email, "password1"), 202);
            account.emailVerifiedAt = new Date();
            account.tokenVersion = 1;
            await account.save();
            const token = issueAccessToken(account);
            const deleted = await request(context.app)
                .delete("/api/auth/me")
                .set("Authorization", "Bearer " + token)
                .send({ currentPassword: "password1" });
            expect(deleted, 200);
            expect(await confirm(challenge.verificationId), 400);
            expect(await complete(pendingCredential.registrationCredential), 400);
            assert.equal(await Session.countDocuments({ userId: account._id }), 0);
            assert.equal(await Credential.countDocuments({ email: account.email }), 0);
            expect(await profile(token), 401);
        }
    );

    await t.test(
        "socket authentication and outgoing events reject revoked and unverified users",
        async () => {
            const user = await User.create({
                name: "Socket",
                email: "socket@example.test",
                password: await bcrypt.hash("password1", 10),
                emailVerifiedAt: new Date(),
                tokenVersion: 1,
            });
            const server = await startSocketTestServer(context.app);
            try {
                const old = server.createClient(
                    jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: "1h" })
                );
                const error = await new Promise((resolve) => old.once("connect_error", resolve));
                assert.match(error.message, /authorized/i);
                old.disconnect();
                const unverified = await User.create({
                    name: "Unverified",
                    email: "unverified@example.test",
                    password: "synthetic-hash",
                });
                const unverifiedSocket = server.createClient(
                    jwt.sign(
                        {
                            id: unverified._id,
                            kind: "access",
                            ver: 0,
                            verified: true,
                        },
                        process.env.JWT_SECRET,
                        { expiresIn: "1h" }
                    )
                );
                await new Promise((resolve) => unverifiedSocket.once("connect_error", resolve));
                unverifiedSocket.disconnect();
                const team = await Team.create({
                    name: "Socket team",
                    createdBy: user._id,
                    members: [user._id],
                });
                const project = await Project.create({
                    name: "Socket project",
                    team: team._id,
                    createdBy: user._id,
                });
                const client = server.createClient(issueAccessToken(user));
                await new Promise((resolve, reject) => {
                    client.once("connect", resolve);
                    client.once("connect_error", reject);
                });
                client.emit("joinProject", project._id.toString());
                const deadline = Date.now() + 3000;
                while (
                    !(await getIO().in(projectRoom(project._id)).fetchSockets()).length &&
                    Date.now() < deadline
                ) {
                    await new Promise((resolve) => setTimeout(resolve, 20));
                }
                assert.equal((await getIO().in(projectRoom(project._id)).fetchSockets()).length, 1);
                const received = new Promise((resolve) => client.once("testEvent", resolve));
                await emitToProject(project._id, "testEvent", { ok: true });
                assert.deepEqual(await received, { ok: true });
                await User.updateOne({ _id: user._id }, { $inc: { tokenVersion: 1 } });
                const disconnected = new Promise((resolve) => client.once("disconnect", resolve));
                await emitToUser(user._id, "newNotification", { message: "test" });
                await disconnected;
            } finally {
                await server.close();
            }
        }
    );

    await t.test(
        "disabled endpoints and invalid activation configuration fail safely",
        async () => {
            process.env.EMAIL_VERIFICATION_ENABLED = "false";
            try {
                const before = messages.length;
                expect(
                    await post("/verification/confirm", { verificationId: "bad", otp: "123456" }),
                    404
                );
                expect(await complete("bad"), 404);
                assert.equal(messages.length, before);
                await verifyEmailVerificationReadiness();
                process.env.EMAIL_VERIFICATION_ENABLED = "invalid";
                await assert.rejects(verifyEmailVerificationReadiness());
            } finally {
                process.env.EMAIL_VERIFICATION_ENABLED = "true";
            }
        }
    );
});

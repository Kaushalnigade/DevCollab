const assert = require("node:assert/strict");
const { once } = require("node:events");
const test = require("node:test");
const { setTimeout: delay } = require("node:timers/promises");
const bcrypt = require("bcryptjs");
const request = require("supertest");
const { createTestContext } = require("./support/testContext");
const { startSocketTestServer } = require("./support/socketServer");
const { verifyOtpDatabaseReadiness } = require("../config/otpReadiness");
const User = require("../models/User");
const Session = require("../models/OtpVerificationSession");
const Credential = require("../models/OtpRegistrationCredential");
const Team = require("../models/Team");
const { issueAccessToken } = require("../services/authTokens");
const { createOtpService } = require("../services/otpService");
const { createLoginLimiter, readLoginLimits } = require("../services/loginRateLimit");
const { credentialDigest } = require("../services/otpSecurity");

const PASSWORD = "original synthetic password";
const REPLACEMENT = " new browser-safe password ";
const HOUR = 3600000;

const expect = (response, status) => {
    assert.equal(response.status, status, response.body?.message);
    assert.match(response.headers["cache-control"] || "", /no-store/);
    return response.body;
};

async function eventually(check) {
    for (let attempt = 0; attempt < 80; attempt += 1) {
        const found = await check();
        if (found) return found;
        await delay(20);
    }
    assert.fail("Timed out waiting for isolated background work.");
}

test(
    "account recovery and email changes against an isolated replica set",
    { timeout: 120000 },
    async (t) => {
        const context = await createTestContext();
        let socketServer;
        t.after(async () => {
            try {
                await socketServer?.close();
            } finally {
                await context.close();
            }
        });
        await context.connectDatabase();
        socketServer = await startSocketTestServer(context.app);
        const app = context.app;
        const databaseTime = Date.now();
        let now = databaseTime;
        const sent = [];
        const notices = [];
        const settings = { OTP_HMAC_SECRET: "synthetic-account-management-key-at-least-32" };
        let failOtp = false;
        let deliveryHold;
        let failNotice = false;
        const service = createOtpService({
            env: settings,
            now: () => new Date(now),
            sendVerificationEmail: async (message) => {
                sent.push(message);
                if (deliveryHold) await deliveryHold;
                if (failOtp) throw new Error("Synthetic SMTP rejection");
            },
        });
        app.locals.otpService = service;
        app.locals.loginLimiter = createLoginLimiter({ now: () => now });
        app.locals.sendAccountSecurityEmail = async (notice) => {
            notices.push(notice);
            if (failNotice) throw new Error("Synthetic security notice rejection");
        };
        const seed = async (name, verified = true) => {
            const email = name + "@example.test";
            return User.create({
                name,
                email,
                emailVerifiedAt: verified ? new Date(databaseTime) : null,
                password: await bcrypt.hash(PASSWORD, 4),
            });
        };
        const post = (path, body, token) => {
            const pending = request(app)
                .post("/api/auth" + path)
                .send(body);
            return token ? pending.set("Authorization", "Bearer " + token) : pending;
        };
        const profile = (token) =>
            request(app)
                .get("/api/auth/me")
                .set("Authorization", "Bearer " + token);
        const active = (id) => eventually(() => Session.exists({ _id: id, status: "active" }));
        const lastOtp = () => sent.at(-1).otp;
        const wrongOtp = () => (lastOtp() === "000000" ? "000001" : "000000");
        const start = async (email) => {
            const challenge = expect(await post("/forgot-password", { email }), 202);
            await active(challenge.verificationId);
            return challenge;
        };
        const verify = (challenge, otp = lastOtp()) =>
            post("/password-reset/verify", {
                verificationId: challenge.verificationId,
                otp,
            });
        const authorize = async (email) =>
            expect(await verify(await start(email)), 200).resetCredential;
        const reset = (resetCredential, password = REPLACEMENT, confirmPassword = password) =>
            post("/reset-password", { resetCredential, password, confirmPassword });
        const startChange = (token, newEmail, currentPassword = PASSWORD) =>
            post("/email/change/request", { newEmail, currentPassword }, token);
        const confirmChange = (token, challenge, otp = lastOtp()) =>
            post(
                "/email/change/confirm",
                {
                    verificationId: challenge.verificationId,
                    otp,
                },
                token
            );
        const resend = (challenge, token) =>
            post(
                token ? "/email/change/resend" : "/password-reset/resend",
                {
                    verificationId: challenge.verificationId,
                },
                token
            );
        const login = (email, password) => post("/login", { email, password });
        const newWindow = () => {
            now += HOUR;
        };

        await t.test(
            "management routes default to disabled and readiness requires the new index",
            async () => {
                for (const path of [
                    "/forgot-password",
                    "/password-reset/verify",
                    "/password-reset/resend",
                    "/reset-password",
                    "/email/change/request",
                    "/email/change/confirm",
                    "/email/change/resend",
                ]) {
                    expect(await post(path, {}), 404);
                }
                const { body } = await request(app).get("/api/config/auth");
                assert.deepEqual(body, { emailVerificationEnabled: false });
                process.env.EMAIL_VERIFICATION_ENABLED = "true";
                process.env.ACCOUNT_MANAGEMENT_ENABLED = "true";
                const enabled = await request(app).get("/api/config/auth");
                assert.deepEqual(enabled.body, {
                    emailVerificationEnabled: true,
                    accountManagementEnabled: true,
                });
                await verifyOtpDatabaseReadiness(undefined, { accountManagement: true });
                await Session.collection.dropIndex("userId_1_status_1");
                try {
                    await assert.rejects(
                        verifyOtpDatabaseReadiness(undefined, { accountManagement: true }),
                        /indexes are missing/
                    );
                } finally {
                    await Session.createIndexes();
                }
            }
        );

        await t.test(
            "registered, unregistered and unverified addresses have identical public start and resend shapes",
            async () => {
                const known = await seed("recovery-known");
                const unverified = await seed("recovery-unverified", false);
                const before = sent.length;
                expect(await post("/forgot-password", { email: "malformed" }), 400);
                const eligible = await start(known.email.toUpperCase());
                const unknown = await start("recovery-absent@example.test");
                const legacy = await start(unverified.email);
                const publicShape = ({ verificationId: _id, ...data }) => data;
                assert.deepEqual(publicShape(eligible), publicShape(unknown));
                assert.deepEqual(publicShape(legacy), publicShape(unknown));
                assert.equal(sent.length - before, 1);
                assert.equal(sent.at(-1).purpose, "password-recovery");
                assert.equal(sent.at(-1).email, known.email);
                assert.equal((await User.findById(unverified._id)).emailVerifiedAt, null);
                assert.ok(await User.exists({ _id: known._id, tokenVersion: 0 }));
                assert.equal(
                    await User.countDocuments({ email: "recovery-absent@example.test" }),
                    0
                );
                expect(await profile(issueAccessToken(known)), 200);
                assert.ok(Number((await resend(unknown)).headers["retry-after"]) > 0);
                expect(await resend(legacy), 429);
                now += 61000;
                assert.deepEqual(
                    publicShape(expect(await resend(eligible), 202)),
                    publicShape(expect(await resend(unknown), 202))
                );
                await Promise.all([
                    active(eligible.verificationId),
                    active(unknown.verificationId),
                ]);
                assert.equal(sent.length - before, 2);
                assert.deepEqual(
                    expect(await verify(eligible, wrongOtp()), 400),
                    expect(await verify(unknown, wrongOtp()), 400)
                );
            }
        );

        await t.test(
            "recovery returns before delivery and masks rejected SMTP without making its code usable",
            async () => {
                newWindow();
                const known = await seed("recovery-mail-failure");
                failOtp = true;
                try {
                    let release;
                    deliveryHold = new Promise((resolve) => {
                        release = resolve;
                    });
                    let real;
                    try {
                        const response = await post("/forgot-password", {
                            email: known.email,
                        }).timeout(3000);
                        real = expect(response, 202);
                        await eventually(() => sent.at(-1)?.email === known.email);
                        assert.ok(
                            await Session.exists({ _id: real.verificationId, status: "pending" })
                        );
                    } finally {
                        deliveryHold = undefined;
                        release();
                    }
                    await active(real.verificationId);
                    const decoy = await start("recovery-other-absent@example.test");
                    assert.equal(real.message, decoy.message);
                    assert.deepEqual(
                        expect(await verify(real), 400),
                        expect(await verify(decoy), 400)
                    );
                    now += 61000;
                    expect(await resend(real), 202);
                    expect(await resend(decoy), 202);
                    await Promise.all([active(real.verificationId), active(decoy.verificationId)]);
                    expect(await verify(real), 400);
                } finally {
                    failOtp = false;
                }
            }
        );

        await t.test(
            "recovery enforces cooldown, resend count, expiry, and the shared incorrect-attempt budget",
            async () => {
                newWindow();
                const first = await seed("recovery-attempts");
                const challenge = await start(first.email);
                const oldOtp = lastOtp();
                expect(await resend(challenge), 429);
                now += 61000;
                expect(await resend(challenge), 202);
                await active(challenge.verificationId);
                assert.notEqual(lastOtp(), oldOtp);
                expect(await verify(challenge, oldOtp), 400);
                for (let attempt = 0; attempt < 3; attempt += 1)
                    expect(await verify(challenge, wrongOtp()), 400);
                expect(await verify(challenge, wrongOtp()), 429);
                expect(await verify(challenge), 429);
                expect(await post("/forgot-password", { email: first.email }), 429);
                const resending = await start((await seed("recovery-resends")).email);
                for (let count = 0; count < 3; count += 1) {
                    now += 61000;
                    expect(await resend(resending), 202);
                    await active(resending.verificationId);
                }
                now += 61000;
                expect(await resend(resending), 429);
                now += 11 * 60000;
                expect(await verify(resending), 400);
            }
        );

        await t.test(
            "credentials are digest-only, purpose-scoped, short-lived and never authenticate REST",
            async () => {
                newWindow();
                const user = await seed("recovery-credential");
                const challenge = await start(user.email);
                const otp = lastOtp();
                const session = await Session.collection.findOne({ _id: challenge.verificationId });
                assert.equal(session.otp, undefined);
                assert.match(session.otpDigest, /^[a-f0-9]{64}$/);
                assert.notEqual(session.otpDigest, otp);
                expect(
                    await post("/verification/confirm", {
                        verificationId: challenge.verificationId,
                        otp,
                    }),
                    400
                );
                const body = expect(await verify(challenge), 200);
                assert.deepEqual(Object.keys(body).sort(), ["expiresAt", "resetCredential"]);
                expect(await verify(challenge, otp), 400);
                const stored = await Credential.collection.findOne({
                    verificationSessionId: challenge.verificationId,
                });
                assert.equal(stored.digest, credentialDigest(body.resetCredential));
                assert.equal(stored.credential, undefined);
                assert.equal(stored.purpose, "password-recovery");
                expect(await profile(body.resetCredential), 401);
                expect(
                    await post("/register/complete", {
                        registrationCredential: body.resetCredential,
                        name: "Synthetic",
                        password: PASSWORD,
                        confirmPassword: PASSWORD,
                    }),
                    400
                );
                expect(await reset("invalid"), 400);
                now += 5 * 60000;
                expect(await reset(body.resetCredential), 400);
                assert.equal((await User.findById(user._id)).tokenVersion, 0);
                const registration = expect(
                    await post("/register", { email: "scope-registration@example.test" }),
                    202
                );
                const { registrationCredential } = expect(
                    await post("/verification/confirm", {
                        verificationId: registration.verificationId,
                        otp: lastOtp(),
                    }),
                    200
                );
                expect(await reset(registrationCredential), 400);
            }
        );

        await t.test(
            "reset validates password bytes, commits once, revokes JWTs and sockets, and survives notice failure",
            async () => {
                newWindow();
                const user = await seed("recovery-reset");
                const token = issueAccessToken(user);
                const outsider = await seed("recovery-socket-outsider");
                const sockets = [
                    socketServer.createClient(token),
                    socketServer.createClient(token),
                ];
                const unrelated = socketServer.createClient(issueAccessToken(outsider));
                await Promise.all([...sockets, unrelated].map((socket) => once(socket, "connect")));
                const disconnects = sockets.map((socket) => once(socket, "disconnect"));
                const emailChange = expect(
                    await startChange(token, "reset-stale-change@example.test"),
                    202
                );
                const emailOtp = lastOtp();
                const credential = await authorize(user.email);
                now += 61000;
                const outstanding = await authorize(user.email);
                expect(await reset(credential, "short"), 400);
                expect(await reset(credential, "      "), 400);
                expect(await reset(credential, "é".repeat(37)), 400);
                expect(await reset(credential, REPLACEMENT, "different value"), 400);
                failNotice = true;
                try {
                    const outcomes = await Promise.all([reset(credential), reset(credential)]);
                    assert.deepEqual(outcomes.map((entry) => entry.status).sort(), [200, 400]);
                    await Promise.all(disconnects);
                    assert.equal(unrelated.connected, true);
                    const oldConnection = socketServer.createClient(token);
                    await new Promise((resolve) => oldConnection.once("connect_error", resolve));
                    oldConnection.disconnect();
                    expect(await profile(token), 401);
                    expect(await login(user.email, PASSWORD), 400);
                    const fresh = expect(await login(user.email, REPLACEMENT), 200).token;
                    const storedUser = await User.findById(user._id).select("+password");
                    assert.equal(storedUser.tokenVersion, 1);
                    assert.notEqual(storedUser.password, REPLACEMENT);
                    assert.equal(await bcrypt.compare(REPLACEMENT, storedUser.password), true);
                    expect(await confirmChange(fresh, emailChange, emailOtp), 400);
                    expect(await reset(credential), 400);
                    expect(await reset(outstanding), 400);
                    assert.equal(
                        await Credential.exists({ digest: credentialDigest(outstanding) }),
                        null
                    );
                    await eventually(() =>
                        notices.some(
                            (note) =>
                                note.email === user.email && note.purpose === "password-recovery"
                        )
                    );
                } finally {
                    unrelated.disconnect();
                    failNotice = false;
                }
            }
        );

        await t.test(
            "reset rejects stale context and rolls back credential consumption and the account update",
            async () => {
                newWindow();
                const user = await seed("recovery-rollback");
                const credential = await authorize(user.email);
                const invalidate = service.invalidateAccountChallenges;
                service.invalidateAccountChallenges = async () => {
                    throw new Error("Synthetic transaction failure");
                };
                try {
                    expect(await reset(credential), 503);
                } finally {
                    service.invalidateAccountChallenges = invalidate;
                }
                assert.equal(
                    (await Credential.findOne({ digest: credentialDigest(credential) })).consumedAt,
                    null
                );
                expect(await profile(issueAccessToken(user)), 200);
                await User.updateOne({ _id: user._id }, { $inc: { tokenVersion: 1 } });
                expect(await reset(credential), 400);
                assert.equal(
                    await bcrypt.compare(
                        PASSWORD,
                        (await User.findById(user._id).select("+password")).password
                    ),
                    true
                );
            }
        );

        await t.test(
            "email change requires verified auth, current password, a distinct available email, and rate-limits confirmation",
            async () => {
                newWindow();
                const user = await seed("change-validation");
                const legacy = await seed("change-unverified", false);
                const reserved = await seed("change-reserved");
                const token = issueAccessToken(user);
                expect(await startChange(undefined, "change-target@example.test"), 401);
                let legacyToken;
                process.env.EMAIL_VERIFICATION_ENABLED = "false";
                try {
                    legacyToken = issueAccessToken(legacy);
                } finally {
                    process.env.EMAIL_VERIFICATION_ENABLED = "true";
                }
                expect(await startChange(legacyToken, "change-target@example.test"), 401);
                expect(await startChange(token, "malformed"), 400);
                expect(await startChange(token, user.email.toUpperCase()), 400);
                expect(await startChange(token, reserved.email), 409);
                for (let attempt = 0; attempt < readLoginLimits({}).account; attempt += 1) {
                    expect(await startChange(token, "change-target@example.test", "wrong"), 400);
                }
                const throttled = await startChange(token, "change-target@example.test");
                expect(throttled, 429);
                assert.ok(Number(throttled.headers["retry-after"]) > 0);
                const patch = await request(app)
                    .patch("/api/auth/me")
                    .set("Authorization", "Bearer " + token)
                    .send({ email: "change-target@example.test" });
                expect(patch, 400);
                assert.ok(await User.exists({ _id: user._id, email: user.email, tokenVersion: 0 }));
            }
        );

        await t.test(
            "email OTP is purpose- and account-bound, resends invalidate codes, and expiration is explicit",
            async () => {
                newWindow();
                const user = await seed("change-otp");
                const another = await seed("change-otp-other");
                const token = issueAccessToken(user);
                const outsider = issueAccessToken(another);
                const target = "change-otp-target@example.test";
                const challenge = expect(await startChange(token, target), 202);
                const code = lastOtp();
                assert.equal(sent.at(-1).purpose, "email-change");
                assert.equal(sent.at(-1).email, target);
                expect(await confirmChange(outsider, challenge, code), 400);
                expect(await resend(challenge, outsider), 400);
                expect(await verify(challenge, code), 400);
                expect(await confirmChange(token, challenge, wrongOtp()), 400);
                expect(await resend(challenge, token), 429);
                now += 61000;
                expect(await resend(challenge, token), 202);
                assert.notEqual(lastOtp(), code);
                expect(await confirmChange(token, challenge, code), 400);
                now += 10 * 60000;
                expect(await confirmChange(token, challenge), 400);
                assert.ok(await User.exists({ _id: user._id, email: user.email }));
            }
        );

        await t.test(
            "verified email change commits once, preserves identity and ownership, and revokes old recovery and sessions",
            async () => {
                newWindow();
                const user = await seed("change-success");
                const token = issueAccessToken(user);
                const team = await Team.create({
                    name: "Synthetic team",
                    createdBy: user._id,
                    members: [user._id],
                });
                const credential = await authorize(user.email);
                const target = "change-success-target@example.test";
                const registration = expect(await post("/register", { email: target }), 202);
                const { registrationCredential } = expect(
                    await post("/verification/confirm", {
                        verificationId: registration.verificationId,
                        otp: lastOtp(),
                    }),
                    200
                );
                now += 61000;
                const challenge = expect(await startChange(token, target), 202);
                const code = lastOtp();
                const socket = socketServer.createClient(token);
                await once(socket, "connect");
                const disconnected = once(socket, "disconnect");
                const results = await Promise.all([
                    confirmChange(token, challenge, code),
                    confirmChange(token, challenge, code),
                ]);
                assert.equal(results.filter((result) => result.status === 200).length, 1);
                const success = results.find((result) => result.status === 200).body;
                assert.deepEqual(Object.keys(success).sort(), ["email", "message"]);
                assert.equal(success.email, target);
                await disconnected;
                expect(await profile(token), 401);
                expect(await login(user.email, PASSWORD), 400);
                const fresh = expect(await login(target, PASSWORD), 200).token;
                const changed = expect(await profile(fresh), 200);
                assert.equal(changed._id, user.id);
                assert.equal(changed.email, target);
                assert.equal(Date.parse(changed.emailVerifiedAt), now);
                assert.ok(
                    await Team.exists({ _id: team._id, createdBy: user._id, members: user._id })
                );
                assert.equal(
                    (await User.findById(user._id).select("+password")).password,
                    user.password
                );
                expect(await confirmChange(fresh, challenge, code), 400);
                expect(await reset(credential), 400);
                assert.equal(
                    await Credential.exists({ digest: credentialDigest(registrationCredential) }),
                    null
                );
                assert.equal(
                    await Credential.exists({ digest: credentialDigest(credential) }),
                    null
                );
                await eventually(() =>
                    notices.some(
                        (note) => note.email === user.email && note.purpose === "email-change"
                    )
                );
                assert.equal(
                    notices.some((note) => note.email === target),
                    false
                );
            }
        );

        await t.test(
            "email uniqueness is rechecked at commit and transaction failure preserves the challenge",
            async () => {
                newWindow();
                const user = await seed("change-rollback");
                const other = await seed("change-rollback-other");
                const token = issueAccessToken(user);
                const otherToken = issueAccessToken(other);
                const target = "change-raced-target@example.test";
                const theirChallenge = expect(await startChange(otherToken, target), 202);
                const theirCode = lastOtp();
                now += 61000;
                const myChallenge = expect(await startChange(token, target), 202);
                const myCode = lastOtp();
                const invalidate = service.invalidateAccountChallenges;
                service.invalidateAccountChallenges = async () => {
                    throw new Error("Synthetic transaction failure");
                };
                try {
                    expect(await confirmChange(token, myChallenge, myCode), 503);
                } finally {
                    service.invalidateAccountChallenges = invalidate;
                }
                expect(await profile(token), 200);
                assert.ok(
                    await Session.exists({ _id: myChallenge.verificationId, status: "active" })
                );
                const updates = await Promise.all([
                    confirmChange(otherToken, theirChallenge, theirCode),
                    confirmChange(token, myChallenge, myCode),
                ]);
                assert.deepEqual(updates.map((update) => update.status).sort(), [200, 409]);
                assert.equal(await User.countDocuments({ email: target }), 1);
            }
        );

        await t.test(
            "stale context and deleted accounts cannot complete either workflow",
            async () => {
                newWindow();
                const user = await seed("change-deleted");
                const token = issueAccessToken(user);
                const change = expect(
                    await startChange(token, "change-deleted-target@example.test"),
                    202
                );
                const changeCode = lastOtp();
                const credential = await authorize(user.email);
                await User.updateOne({ _id: user._id }, { $inc: { tokenVersion: 1 } });
                const updatedToken = issueAccessToken(await User.findById(user._id));
                expect(await confirmChange(updatedToken, change, changeCode), 400);
                const removed = await request(app)
                    .delete("/api/auth/me")
                    .set("Authorization", "Bearer " + updatedToken)
                    .send({ currentPassword: PASSWORD });
                expect(removed, 200);
                expect(await reset(credential), 400);
                expect(await confirmChange(updatedToken, change, changeCode), 401);
                assert.equal(await Session.exists({ userId: user._id }), null);
                assert.equal(
                    await Credential.exists({ digest: credentialDigest(credential) }),
                    null
                );
                assert.equal(await User.exists({ _id: user._id }), null);
            }
        );

        await t.test("all OTP purposes share the global delivery budget", async () => {
            now += 24 * HOUR;
            settings.OTP_EMAIL_SENDS_PER_DAY = "1";
            const decoy = await start("budget-decoy@example.test");
            expect(await post("/register", { email: "budget-registration@example.test" }), 429);
            const user = await seed("budget-change");
            expect(
                await startChange(issueAccessToken(user), "budget-change-new@example.test"),
                429
            );
            now += 61000;
            expect(await resend(decoy), 429);
        });
        await t.test("new management requests have durable global admission limits", async () => {
            now += 24 * HOUR;
            settings.OTP_EMAIL_SENDS_PER_DAY = "100";
            const previous = process.env.LOGIN_MAX_GLOBAL_ATTEMPTS;
            process.env.LOGIN_MAX_GLOBAL_ATTEMPTS = "1";
            try {
                await start("admission-first@example.test");
                const limited = await post("/forgot-password", {
                    email: "admission-second@example.test",
                });
                expect(limited, 429);
                assert.ok(Number(limited.headers["retry-after"]) > 0);
                assert.equal(
                    await Session.exists({ email: "admission-second@example.test" }),
                    null
                );
                newWindow();
                await start("admission-second@example.test");
            } finally {
                if (previous === undefined) delete process.env.LOGIN_MAX_GLOBAL_ATTEMPTS;
                else process.env.LOGIN_MAX_GLOBAL_ATTEMPTS = previous;
            }
        });
    }
);

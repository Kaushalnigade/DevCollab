const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const mongoose = require("mongoose");
const { createTestContext } = require("./support/testContext");
const { createOtpService } = require("../services/otpService");
const { credentialDigest } = require("../services/otpSecurity");
const Session = require("../models/OtpVerificationSession");
const Credential = require("../models/OtpRegistrationCredential");
const RateLimit = require("../models/OtpRateLimit");
const User = require("../models/User");

const purpose = "registration";
const email = "person@example.test";
const ip = "192.0.2.1";
const secret = "synthetic-test-secret-with-at-least-32-bytes";

test("isolated OTP foundation integration suite", { timeout: 240000 }, async (t) => {
    const context = await createTestContext();
    t.after(() => context.close());
    await context.connectDatabase();

    const scenario = async (name, run) =>
        t.test(name, async () => {
            // The harness checks the loopback replica set and generated database name before connecting.
            await Promise.all([
                Session.deleteMany({}),
                Credential.deleteMany({}),
                RateLimit.deleteMany({}),
            ]);
            let time = (Math.floor(Date.now() / 3_600_000) + 1) * 3_600_000 + 60_000;
            const messages = [];
            const clock = {
                advance: (milliseconds) => {
                    time += milliseconds;
                },
            };
            const createService = (
                settings = {},
                deliver = async (message) => {
                    messages.push(message);
                }
            ) =>
                createOtpService({
                    env: { OTP_HMAC_SECRET: secret, ...settings },
                    now: () => new Date(time),
                    sendVerificationEmail: deliver,
                });
            const start = (service, overrides = {}) =>
                service.createVerificationSession({ email, ip, purpose, ...overrides });
            const verify = (service, sessionId, otp = messages.at(-1).otp) =>
                service.verify({ sessionId, purpose, otp });
            const consume = (service, result, transaction, overrides = {}) =>
                service.consumeRegistrationCredential({
                    credential: result.credential,
                    email,
                    sessionId: result.sessionId,
                    purpose,
                    transaction,
                    ...overrides,
                });
            const transaction = async (operation) => {
                const session = await mongoose.startSession();
                try {
                    return await session.withTransaction(() => operation(session));
                } finally {
                    await session.endSession();
                }
            };
            await run({ createService, start, verify, consume, transaction, clock, messages });
        });

    await scenario(
        "stores only digests and issues a bound single-use credential",
        async ({ createService, start, verify, consume, transaction, messages }) => {
            const service = createService();
            const session = await start(service, { email: " Person@Example.Test " });
            assert.equal(messages.length, 1);
            const stored = await Session.findById(session.sessionId).select("+otpDigest").lean();
            assert.equal(stored.email, email);
            assert.match(stored.otpDigest, /^[a-f0-9]{64}$/);
            assert.equal(Object.values(stored).includes(messages[0].otp), false);
            const verified = await verify(service, session.sessionId);
            assert.equal(verified.verified, true);
            await assert.rejects(verify(service, session.sessionId), { code: "OTP_INVALID" });
            const credential = await Credential.findOne({
                verificationSessionId: session.sessionId,
            })
                .select("+digest")
                .lean();
            assert.equal(credential.digest, credentialDigest(verified.credential));
            assert.equal(Object.values(credential).includes(verified.credential), false);
            const result = { ...verified, sessionId: session.sessionId };
            await assert.rejects(consume(service, result, null), { code: "OTP_INVALID" });
            await assert.rejects(
                transaction((tx) => consume(service, result, tx, { email: "other@example.test" })),
                { code: "OTP_INVALID" }
            );
            await assert.rejects(
                transaction((tx) => consume(service, result, tx, { purpose: "email-change" })),
                { code: "OTP_INVALID" }
            );
            assert.equal((await transaction((tx) => consume(service, result, tx))).email, email);
            await assert.rejects(
                transaction((tx) => consume(service, result, tx)),
                { code: "OTP_INVALID" }
            );
        }
    );

    await scenario(
        "an unverified replacement request cannot revoke an already verified credential",
        async ({ createService, start, verify, consume, transaction, clock }) => {
            const service = createService();
            const first = await start(service);
            const verified = await verify(service, first.sessionId);
            clock.advance(60_000);
            await start(service);
            const result = { ...verified, sessionId: first.sessionId };
            assert.equal((await transaction((tx) => consume(service, result, tx))).email, email);
        }
    );

    await scenario(
        "expires codes, sessions and credentials without waiting for TTL",
        async ({ createService, start, verify, consume, transaction, clock }) => {
            const service = createService();
            const first = await start(service);
            clock.advance(10 * 60_000);
            await assert.rejects(verify(service, first.sessionId), { code: "OTP_EXPIRED" });
            clock.advance(60_000);
            const second = await start(service, { email: "second@example.test" });
            const result = await verify(service, second.sessionId);
            clock.advance(5 * 60_000);
            await assert.rejects(
                transaction((tx) =>
                    consume(service, { ...result, sessionId: second.sessionId }, tx, {
                        email: "second@example.test",
                    })
                ),
                { code: "OTP_INVALID" }
            );
            clock.advance(30 * 60_000);
            await assert.rejects(service.resend({ sessionId: first.sessionId, purpose }), {
                code: "OTP_EXPIRED",
            });
        }
    );

    await scenario(
        "preserves failed attempts across resends and replacement sessions",
        async ({ createService, start, verify, clock, messages }) => {
            const service = createService();
            const first = await start(service);
            const wrong = () => (messages.at(-1).otp === "000000" ? "111111" : "000000");
            for (let i = 0; i < 2; i += 1) {
                await assert.rejects(verify(service, first.sessionId, wrong()), {
                    code: "OTP_INVALID",
                });
            }
            clock.advance(60_000);
            await service.resend({ sessionId: first.sessionId, purpose });
            assert.equal((await Session.findById(first.sessionId)).failedAttempts, 2);
            clock.advance(60_000);
            const replacement = await start(service);
            await assert.rejects(verify(service, first.sessionId), { code: "OTP_INVALID" });
            for (let i = 0; i < 3; i += 1) {
                await assert.rejects(verify(service, replacement.sessionId, wrong()), {
                    code: "OTP_INVALID",
                });
            }
            await assert.rejects(verify(service, replacement.sessionId), {
                code: "OTP_RATE_LIMITED",
            });
            clock.advance(60_000);
            await assert.rejects(start(service), { code: "OTP_RATE_LIMITED" });
        }
    );

    await scenario(
        "resend cooldown, rolling limit and old code invalidation",
        async ({ createService, start, verify, clock, messages }) => {
            const service = createService();
            const first = await start(service);
            const original = messages[0].otp;
            await assert.rejects(service.resend({ sessionId: first.sessionId, purpose }), {
                code: "OTP_COOLDOWN",
            });
            for (let i = 0; i < 3; i += 1) {
                clock.advance(60_000);
                const resent = await service.resend({ sessionId: first.sessionId, purpose });
                assert.equal(resent.expiresAt.getTime(), first.expiresAt.getTime());
            }
            assert.notEqual(messages.at(-1).otp, original);
            await assert.rejects(verify(service, first.sessionId, original), {
                code: "OTP_INVALID",
            });
            clock.advance(60_000);
            await assert.rejects(service.resend({ sessionId: first.sessionId, purpose }), {
                code: "OTP_RATE_LIMITED",
            });
            await assert.rejects(start(service), { code: "OTP_RATE_LIMITED" });
        }
    );

    await scenario(
        "resends and credentials cannot extend the original session lifetime",
        async ({ createService, start, verify, consume, transaction, clock }) => {
            const service = createService({ OTP_SESSION_MINUTES: "12" });
            const first = await start(service);
            clock.advance(9 * 60_000);
            const resent = await service.resend({ sessionId: first.sessionId, purpose });
            assert.equal(resent.otpExpiresAt.getTime(), first.expiresAt.getTime());
            const verified = await verify(service, first.sessionId);
            assert.equal(verified.expiresAt.getTime(), first.expiresAt.getTime());
            clock.advance(3 * 60_000);
            await assert.rejects(
                transaction((tx) =>
                    consume(service, { ...verified, sessionId: first.sessionId }, tx)
                ),
                { code: "OTP_INVALID" }
            );
        }
    );

    await scenario(
        "concurrent verification and resend cannot reuse a challenge",
        async ({ createService, start, verify, clock }) => {
            const service = createService();
            const first = await start(service);
            clock.advance(60_000);
            const resends = await Promise.allSettled([
                service.resend({ sessionId: first.sessionId, purpose }),
                service.resend({ sessionId: first.sessionId, purpose }),
            ]);
            assert.equal(resends.filter((entry) => entry.status === "fulfilled").length, 1);
            const results = await Promise.allSettled([
                verify(service, first.sessionId),
                verify(service, first.sessionId),
            ]);
            assert.equal(results.filter((entry) => entry.status === "fulfilled").length, 1);
            assert.equal(
                await Credential.countDocuments({ verificationSessionId: first.sessionId }),
                1
            );
        }
    );

    await scenario(
        "concurrent incorrect attempts cannot exceed the budget",
        async ({ createService, start, verify, messages }) => {
            const service = createService();
            const first = await start(service);
            const wrong = messages[0].otp === "000000" ? "111111" : "000000";
            await Promise.allSettled(
                Array.from({ length: 10 }, () => verify(service, first.sessionId, wrong))
            );
            const stored = await Session.findById(first.sessionId);
            assert.equal(stored.failedAttempts, 5);
            assert.equal(stored.status, "locked");
        }
    );

    await scenario(
        "per-email and per-IP session limits are atomic",
        async ({ createService, start, clock }) => {
            const service = createService({
                OTP_SESSIONS_PER_EMAIL_PER_HOUR: "2",
                OTP_SESSIONS_PER_IP_PER_HOUR: "4",
            });
            await start(service);
            clock.advance(60_000);
            await start(service);
            clock.advance(60_000);
            await assert.rejects(start(service), { code: "OTP_RATE_LIMITED" });
            await start(service, { email: "second@example.test" });
            const results = await Promise.allSettled([
                start(service, { email: "third@example.test" }),
                start(service, { email: "fourth@example.test" }),
            ]);
            assert.equal(results.filter((entry) => entry.status === "fulfilled").length, 1);
        }
    );

    await scenario(
        "a failed resend invalidates the old code and consumes the send budget",
        async ({ createService, start, verify, clock, messages }) => {
            let calls = 0;
            const service = createService({ OTP_EMAIL_SENDS_PER_DAY: "2" }, async (message) => {
                calls += 1;
                messages.push(message);
                if (calls === 2) throw new Error("ambiguous mock SMTP failure");
            });
            const first = await start(service);
            const oldCode = messages[0].otp;
            clock.advance(60_000);
            await assert.rejects(service.resend({ sessionId: first.sessionId, purpose }), {
                code: "OTP_DELIVERY_FAILED",
            });
            await assert.rejects(verify(service, first.sessionId, oldCode), {
                code: "OTP_INVALID",
            });
            await assert.rejects(verify(service, first.sessionId, messages[1].otp), {
                code: "OTP_INVALID",
            });
            clock.advance(60_000);
            await assert.rejects(start(service), { code: "OTP_RATE_LIMITED" });
            assert.equal(calls, 2);
        }
    );

    await scenario(
        "global send budget includes resends and failed delivery",
        async ({ createService, start, clock }) => {
            let attempts = 0;
            const service = createService({ OTP_EMAIL_SENDS_PER_DAY: "2" }, async () => {
                attempts += 1;
                throw new Error("ambiguous mock SMTP failure");
            });
            await assert.rejects(start(service), { code: "OTP_DELIVERY_FAILED" });
            clock.advance(60_000);
            await assert.rejects(start(service), { code: "OTP_DELIVERY_FAILED" });
            clock.advance(60_000);
            await assert.rejects(start(service), { code: "OTP_RATE_LIMITED" });
            assert.equal(attempts, 2);
            assert.equal(await Session.countDocuments({ status: "active" }), 0);
        }
    );

    await scenario(
        "late SMTP completion cannot activate a replaced challenge",
        async ({ createService, start, clock }) => {
            let release;
            let entered;
            const ready = new Promise((resolve) => {
                entered = resolve;
            });
            const pending = new Promise((resolve) => {
                release = resolve;
            });
            let sends = 0;
            const service = createService({}, async () => {
                sends += 1;
                if (sends === 1) {
                    entered();
                    await pending;
                }
            });
            const first = start(service);
            const firstResult = first.then(
                () => null,
                (error) => error
            );
            await ready;
            clock.advance(60_000);
            const replacement = await start(service);
            release();
            assert.equal((await firstResult).code, "OTP_INVALID");
            assert.equal((await Session.findById(replacement.sessionId)).status, "active");
            assert.equal(await Session.countDocuments({ status: "active" }), 1);
        }
    );

    await scenario(
        "credential consumption rolls back with user creation and rejects concurrent replay",
        async ({ createService, start, verify, consume, transaction }) => {
            const service = createService();
            const session = await start(service);
            const result = {
                ...(await verify(service, session.sessionId)),
                sessionId: session.sessionId,
            };
            await assert.rejects(
                transaction(async (tx) => {
                    await consume(service, result, tx);
                    await User.create([{ name: "Synthetic", email, password: "test-only" }], {
                        session: tx,
                    });
                    throw new Error("rollback");
                }),
                /rollback/
            );
            assert.equal(await User.countDocuments({ email }), 0);
            const results = await Promise.allSettled(
                [1, 2].map(() => transaction((tx) => consume(service, result, tx)))
            );
            assert.equal(results.filter((entry) => entry.status === "fulfilled").length, 1);
        }
    );

    await scenario(
        "future purposes bind the user and do not issue registration credentials",
        async ({ createService, start, messages }) => {
            const service = createService();
            await assert.rejects(start(service, { purpose: "password-recovery" }), {
                code: "OTP_INVALID",
            });
            const session = await start(service, {
                purpose: "password-recovery",
                userId: new mongoose.Types.ObjectId().toString(),
            });
            const verified = await service.verify({
                sessionId: session.sessionId,
                purpose: "password-recovery",
                otp: messages[0].otp,
            });
            assert.deepEqual(verified, { verified: true });
            assert.equal(await Credential.countDocuments(), 0);
        }
    );
});

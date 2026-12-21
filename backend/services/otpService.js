const crypto = require("crypto");
const mongoose = require("mongoose");
const Session = require("../models/OtpVerificationSession");
const Credential = require("../models/OtpRegistrationCredential");
const RateLimit = require("../models/OtpRateLimit");
const { readOtpConfig } = require("../config/otp");
const { sendOtpEmail } = require("./otpEmailService");
const {
    normalizeEmail,
    generateOtp,
    isOtp,
    otpDigest,
    matchesDigest,
    generateCredential,
    credentialDigest,
    isCredential,
    normalizeIp,
    hmac,
} = require("./otpSecurity");

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

class OtpError extends Error {
    constructor(code, message) {
        super(message);
        this.name = "OtpError";
        this.code = code;
    }
}

const invalid = () => new OtpError("OTP_INVALID", "The verification request is invalid.");
const expired = () => new OtpError("OTP_EXPIRED", "The verification session or code has expired.");
const limited = () =>
    new OtpError("OTP_RATE_LIMITED", "Too many attempts. Please try again later.");
const cooldown = () => new OtpError("OTP_COOLDOWN", "Please wait before requesting another code.");
const deliveryFailed = () =>
    new OtpError("OTP_DELIVERY_FAILED", "The verification email could not be sent.");

const validSessionId = (value) =>
    typeof value === "string" &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value);

const runTransaction = async (operation) => {
    // Concurrent first inserts of a rate-limit key can raise a duplicate-key error.
    // Retry the entire transaction so it reads the winning counter.
    for (let attempt = 0; ; attempt += 1) {
        const session = await mongoose.startSession();
        try {
            return await session.withTransaction(() => operation(session), {
                readConcern: { level: "snapshot" },
                writeConcern: { w: "majority" },
            });
        } catch (error) {
            if (error.code !== 11000 || attempt >= 4) throw error;
        } finally {
            await session.endSession();
        }
    }
};

const createOtpService = ({
    env = () => process.env,
    now = () => new Date(),
    sendVerificationEmail = sendOtpEmail,
} = {}) => {
    const configuration = () => readOtpConfig(typeof env === "function" ? env() : env);
    const accountContext = (user) =>
        hmac(configuration().secret, [
            "account-context",
            user._id.toString(),
            user.email,
            user.password,
            user.tokenVersion || 0,
            user.emailVerifiedAt ? new Date(user.emailVerifiedAt).toISOString() : null,
        ]);
    const date = () => new Date(now());
    const keyFor = (config, kind, value) => kind + ":" + hmac(config.secret, [kind, value]);
    const windowKey = (kind, identity, time, length) =>
        kind + ":" + identity + ":" + Math.floor(time.getTime() / length);

    const lockEmail = async (config, email, time, transaction) => {
        const id = keyFor(config, "email-gate", email);
        // All operations for this email write the same document before reading state.
        return RateLimit.findOneAndUpdate(
            { _id: id },
            {
                $inc: { revision: 1 },
                $set: { expiresAt: new Date(time.getTime() + 2 * HOUR) },
                $setOnInsert: { count: 0 },
            },
            { upsert: true, returnDocument: "after", session: transaction }
        );
    };

    const incrementWindow = async (kind, identity, time, length, maximum, transaction) => {
        const id = windowKey(kind, identity, time, length);
        const end = (Math.floor(time.getTime() / length) + 1) * length;
        const counter = await RateLimit.findOneAndUpdate(
            { _id: id },
            { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(end + MINUTE) } },
            { upsert: true, returnDocument: "after", session: transaction }
        );
        if (counter.count > maximum) throw limited();
        return counter.count;
    };

    const recentFailures = (gate, time) =>
        gate.failureTimes.filter((entry) => entry.getTime() > time.getTime() - HOUR);

    const assertFailureBudget = (config, gate, time) => {
        if (recentFailures(gate, time).length >= config.maxAttempts) throw limited();
    };

    const reserveSend = async (config, gate, time, transaction) => {
        const cutoff = time.getTime() - config.resendWindowMinutes * MINUTE;
        const sends = gate.sendTimes.filter((entry) => entry.getTime() > cutoff);
        const last = sends[sends.length - 1];
        if (last && time.getTime() - last.getTime() < config.cooldownSeconds * 1000) {
            throw cooldown();
        }
        // Replacement sessions count toward the same rolling send limit.
        if (sends.length >= config.maxResends + 1) throw limited();
        await incrementWindow(
            "global-send",
            "all",
            time,
            DAY,
            config.sendBudgetPerDay,
            transaction
        );
        await RateLimit.updateOne(
            { _id: gate._id },
            { $set: { sendTimes: [...sends, time] } },
            { session: transaction }
        );
    };

    const deliver = async ({ sessionId, challengeId, email, otp, config }) => {
        try {
            await sendVerificationEmail({ email, otp, validityMinutes: config.validityMinutes });
        } catch {
            // Pending challenges are unusable, even when SMTP accepted a message before failing.
            await Session.updateOne(
                { _id: sessionId, challengeId, status: "pending" },
                { $set: { status: "invalidated" }, $unset: { otpDigest: 1, challengeId: 1 } }
            );
            throw deliveryFailed();
        }
        const time = date();
        const activated = await Session.updateOne(
            {
                _id: sessionId,
                challengeId,
                status: "pending",
                expiresAt: { $gt: time },
                otpExpiresAt: { $gt: time },
            },
            { $set: { status: "active" } }
        );
        if (activated.modifiedCount !== 1) throw invalid();
    };

    const createVerificationSession = async ({ email: input, purpose, userId, ip, context }) => {
        const config = configuration();
        const email = normalizeEmail(input);
        const normalizedIp = normalizeIp(ip);
        if (
            !email ||
            !Session.OTP_PURPOSES.includes(purpose) ||
            !normalizedIp ||
            (purpose === "registration" && userId != null) ||
            (purpose === "existing-user-verification" &&
                (typeof context !== "string" || !/^[a-f0-9]{64}$/.test(context))) ||
            (purpose !== "registration" &&
                (typeof userId !== "string" || !/^[a-f0-9]{24}$/i.test(userId)))
        ) {
            throw invalid();
        }
        const sessionId = crypto.randomUUID();
        const challengeId = crypto.randomUUID();
        let otp = generateOtp();
        const result = await runTransaction(async (transaction) => {
            const time = date();
            const gate = await lockEmail(config, email, time, transaction);
            assertFailureBudget(config, gate, time);
            await incrementWindow(
                "new-email",
                keyFor(config, "email", email),
                time,
                HOUR,
                config.sessionsPerEmail,
                transaction
            );
            await incrementWindow(
                "new-ip",
                keyFor(config, "ip", normalizedIp),
                time,
                HOUR,
                config.sessionsPerIp,
                transaction
            );
            await reserveSend(config, gate, time, transaction);
            const previous = await Session.find({
                email,
                purpose,
                status: { $in: ["pending", "active"] },
            })
                .select("+otpDigest")
                .session(transaction);
            while (
                previous.some((entry) =>
                    matchesDigest(
                        otpDigest(config.secret, entry._id, purpose, otp),
                        entry.otpDigest
                    )
                )
            ) {
                otp = generateOtp();
            }
            await Session.updateMany(
                { email, purpose, status: { $in: ["pending", "active"] } },
                { $set: { status: "invalidated" }, $unset: { otpDigest: 1, challengeId: 1 } },
                { session: transaction }
            );
            const expiresAt = new Date(time.getTime() + config.sessionMinutes * MINUTE);
            const otpExpiresAt = new Date(
                Math.min(expiresAt.getTime(), time.getTime() + config.validityMinutes * MINUTE)
            );
            await Session.create(
                [
                    {
                        _id: sessionId,
                        email,
                        purpose,
                        ...(userId ? { userId } : {}),
                        ...(context ? { accountContext: context } : {}),
                        status: "pending",
                        challengeId,
                        otpDigest: otpDigest(config.secret, sessionId, purpose, otp),
                        otpExpiresAt,
                        expiresAt,
                        lastSentAt: time,
                    },
                ],
                { session: transaction }
            );
            return {
                sessionId,
                expiresAt,
                otpExpiresAt,
                resendAvailableAt: new Date(time.getTime() + config.cooldownSeconds * 1000),
            };
        });
        await deliver({ sessionId, challengeId, email, otp, config });
        return result;
    };

    const resend = async ({ sessionId, purpose }) => {
        const config = configuration();
        if (!validSessionId(sessionId) || !Session.OTP_PURPOSES.includes(purpose)) throw invalid();
        const challengeId = crypto.randomUUID();
        let otp = generateOtp();
        const result = await runTransaction(async (transaction) => {
            const time = date();
            const record = await Session.findOne({ _id: sessionId, purpose })
                .select("+otpDigest +challengeId +previousOtpDigests")
                .session(transaction);
            if (!record) throw invalid();
            const gate = await lockEmail(config, record.email, time, transaction);
            if (record.expiresAt <= time) throw expired();
            if (record.status !== "active") throw invalid();
            assertFailureBudget(config, gate, time);
            // A repeated random code would leave the previous code usable. Reject that draw.
            let digest = otpDigest(config.secret, sessionId, purpose, otp);
            const previousDigests = [...record.previousOtpDigests, record.otpDigest];
            while (previousDigests.some((previous) => matchesDigest(digest, previous))) {
                otp = generateOtp();
                digest = otpDigest(config.secret, sessionId, purpose, otp);
            }
            await reserveSend(config, gate, time, transaction);
            const otpExpiresAt = new Date(
                Math.min(
                    record.expiresAt.getTime(),
                    time.getTime() + config.validityMinutes * MINUTE
                )
            );
            record.status = "pending";
            record.challengeId = challengeId;
            record.otpDigest = digest;
            record.previousOtpDigests = previousDigests;
            record.otpExpiresAt = otpExpiresAt;
            record.lastSentAt = time;
            record.resendCount += 1;
            await record.save({ session: transaction });
            return {
                sessionId,
                expiresAt: record.expiresAt,
                otpExpiresAt,
                email: record.email,
                resendAvailableAt: new Date(time.getTime() + config.cooldownSeconds * 1000),
            };
        });
        await deliver({ sessionId, challengeId, email: result.email, otp, config });
        return {
            sessionId,
            expiresAt: result.expiresAt,
            otpExpiresAt: result.otpExpiresAt,
            resendAvailableAt: result.resendAvailableAt,
        };
    };

    const getChallengePurpose = async (sessionId) => {
        configuration();
        if (!validSessionId(sessionId)) throw invalid();
        const record = await Session.findById(sessionId).select("purpose").lean();
        if (!record) throw invalid();
        return record.purpose;
    };

    const verify = async ({ sessionId, purpose, otp, onVerified }) => {
        const config = configuration();
        if (!validSessionId(sessionId) || !Session.OTP_PURPOSES.includes(purpose) || !isOtp(otp))
            throw invalid();
        const result = await runTransaction(async (transaction) => {
            const time = date();
            const record = await Session.findOne({ _id: sessionId, purpose })
                .select("+otpDigest +challengeId +accountContext")
                .session(transaction);
            if (!record) throw invalid();
            const gate = await lockEmail(config, record.email, time, transaction);
            if (record.expiresAt <= time || record.otpExpiresAt <= time) throw expired();
            if (record.status !== "active") throw invalid();
            if (record.failedAttempts >= config.maxAttempts) throw limited();
            assertFailureBudget(config, gate, time);
            const candidate = otpDigest(config.secret, sessionId, purpose, otp);
            if (!matchesDigest(candidate, record.otpDigest)) {
                await RateLimit.updateOne(
                    { _id: gate._id },
                    { $set: { failureTimes: [...recentFailures(gate, time), time] } },
                    { session: transaction }
                );
                record.failedAttempts += 1;
                if (record.failedAttempts >= config.maxAttempts) {
                    record.status = "locked";
                    record.otpDigest = undefined;
                    record.challengeId = undefined;
                }
                await record.save({ session: transaction });
                // Return the failure so its counters commit before the error is surfaced.
                return { failed: true, locked: record.status === "locked" };
            }
            if (purpose === "existing-user-verification" && typeof onVerified !== "function") {
                throw invalid();
            }
            const account =
                purpose === "existing-user-verification"
                    ? await onVerified({
                          userId: record.userId,
                          email: record.email,
                          accountContext: record.accountContext,
                          transaction,
                      })
                    : undefined;
            record.status = "verified";
            record.verifiedAt = time;
            record.otpDigest = undefined;
            record.challengeId = undefined;
            record.previousOtpDigests = undefined;
            await record.save({ session: transaction });
            if (purpose !== "registration")
                return { verified: true, ...(account ? { account } : {}) };
            const credential = generateCredential();
            const expiresAt = new Date(
                Math.min(
                    record.expiresAt.getTime(),
                    time.getTime() + config.credentialMinutes * MINUTE
                )
            );
            await Credential.create(
                [
                    {
                        digest: credentialDigest(credential),
                        verificationSessionId: sessionId,
                        email: record.email,
                        purpose,
                        expiresAt,
                    },
                ],
                { session: transaction }
            );
            return { verified: true, credential, expiresAt };
        });
        if (result.failed) throw result.locked ? limited() : invalid();
        return result;
    };

    // The caller must create the verified User in the same transaction.
    const consumeRegistrationCredential = async ({
        credential,
        email: input,
        sessionId,
        purpose,
        transaction,
    }) => {
        configuration();
        const email = normalizeEmail(input);
        if (
            !isCredential(credential) ||
            !email ||
            !validSessionId(sessionId) ||
            purpose !== "registration" ||
            !transaction?.inTransaction()
        )
            throw invalid();
        const time = date();
        const consumed = await Credential.findOneAndUpdate(
            {
                digest: credentialDigest(credential),
                verificationSessionId: sessionId,
                email,
                purpose,
                consumedAt: null,
                expiresAt: { $gt: time },
            },
            { $set: { consumedAt: time } },
            { returnDocument: "after", session: transaction }
        );
        if (!consumed) throw invalid();
        const updated = await Session.updateOne(
            { _id: sessionId, email, purpose, status: "verified", expiresAt: { $gt: time } },
            { $set: { status: "consumed" } },
            { session: transaction }
        );
        if (updated.modifiedCount !== 1) throw invalid();
        return { email, verificationSessionId: sessionId };
    };

    const consumeRegistrationToken = async ({ credential, transaction }) => {
        configuration();
        if (!isCredential(credential) || !transaction?.inTransaction()) throw invalid();
        const record = await Credential.findOne({
            digest: credentialDigest(credential),
            purpose: "registration",
            consumedAt: null,
            expiresAt: { $gt: date() },
        })
            .session(transaction)
            .lean();
        if (!record) throw invalid();
        return consumeRegistrationCredential({
            credential,
            transaction,
            email: record.email,
            sessionId: record.verificationSessionId,
            purpose: "registration",
        });
    };

    return {
        createVerificationSession,
        resend,
        verify,
        consumeRegistrationCredential,
        consumeRegistrationToken,
        getChallengePurpose,
        accountContext,
    };
};

module.exports = { createOtpService, OtpError };

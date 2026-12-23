const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const { createOtpService } = require("../services/otpService");
const { normalizeEmail, matchesDigest, isCredential } = require("../services/otpSecurity");
const { issueAccessToken } = require("../services/authTokens");
const { hasOnly, newPasswordError } = require("../utils/authInput");
const { invalidateAccountSessions } = require("../services/sessionVersion");

const defaultService = createOtpService();
const serviceFor = (req) => req.app.locals.otpService || defaultService;
const requirePendingUser = async (service, { userId, email, accountContext }, transaction) => {
    const user = await User.findOne({ _id: userId, email, emailVerifiedAt: null })
        .select("+password")
        .session(transaction);
    if (!user || !matchesDigest(service.accountContext(user), accountContext)) {
        const error = new Error("Verification context is no longer valid.");
        error.code = "OTP_INVALID";
        throw error;
    }
    return user;
};
const badRequest = (res) => res.status(400).json({ message: "Invalid verification request." });
const verificationResponse = (result) => ({
    verificationRequired: true,
    verificationId: result.sessionId,
    expiresAt: result.expiresAt,
    otpExpiresAt: result.otpExpiresAt,
    resendAvailableAt: result.resendAvailableAt,
});
const handleError = (res, error, { includeRetryAfter = false } = {}) => {
    const statuses = {
        OTP_INVALID: 400,
        OTP_EXPIRED: 400,
        OTP_RATE_LIMITED: 429,
        OTP_COOLDOWN: 429,
        OTP_DELIVERY_FAILED: 503,
        OTP_CONFIGURATION_INVALID: 503,
    };
    const status = statuses[error.code];
    if (includeRetryAfter && status === 429 && error.retryAfter)
        res.set("Retry-After", String(error.retryAfter));
    if (status) return res.status(status).json({ message: error.message });
    if (error.code === 11000) return res.status(409).json({ message: "User already exists." });
    return res.status(503).json({ message: "Verification is temporarily unavailable." });
};

const startRegistration = async (req, res) => {
    if (!hasOnly(req.body, ["email"])) return badRequest(res);
    const email = normalizeEmail(req.body.email);
    if (!email) return badRequest(res);
    try {
        if (await User.exists({ email }))
            return res.status(409).json({ message: "User already exists." });
        const result = await serviceFor(req).createVerificationSession({
            email,
            purpose: "registration",
            ip: req.ip,
        });
        return res.status(202).json(verificationResponse(result));
    } catch (error) {
        return handleError(res, error);
    }
};

const loginWithVerification = async (req, res) => {
    const user = req.loginUser;
    const email = normalizeEmail(user.email);
    try {
        if (user.emailVerifiedAt) {
            return res
                .status(200)
                .json({ message: "Login Successful", token: issueAccessToken(user) });
        }
        if (!email)
            return res
                .status(400)
                .json({ message: "Email verification is unavailable for this address." });
        const service = serviceFor(req);
        const result = await service.createVerificationSession({
            email,
            purpose: "existing-user-verification",
            userId: user._id.toString(),
            context: service.accountContext(user),
            ip: req.ip,
        });
        return res.status(202).json(verificationResponse(result));
    } catch (error) {
        return handleError(res, error);
    }
};

const confirmVerification = async (req, res) => {
    if (!hasOnly(req.body, ["verificationId", "otp"])) return badRequest(res);
    try {
        const service = serviceFor(req);
        const purpose = await service.getChallengePurpose(req.body.verificationId);
        if (!["registration", "existing-user-verification"].includes(purpose))
            return badRequest(res);
        const result = await service.verify({
            sessionId: req.body.verificationId,
            purpose,
            otp: req.body.otp,
            onVerified: async (binding) => {
                const { transaction } = binding;
                const user = await requirePendingUser(service, binding, transaction);
                user.emailVerifiedAt = new Date();
                invalidateAccountSessions(user);
                await user.save({ session: transaction });
                return {
                    _id: user._id,
                    tokenVersion: user.tokenVersion,
                    emailVerifiedAt: user.emailVerifiedAt,
                };
            },
        });
        if (purpose === "registration") {
            return res.status(200).json({
                registrationCredential: result.credential,
                expiresAt: result.expiresAt,
            });
        }
        return res
            .status(200)
            .json({ message: "Login Successful", token: issueAccessToken(result.account) });
    } catch (error) {
        return handleError(res, error);
    }
};

const resendVerification = async (req, res) => {
    if (!hasOnly(req.body, ["verificationId"])) return badRequest(res);
    try {
        const service = serviceFor(req);
        const purpose = await service.getChallengePurpose(req.body.verificationId);
        if (!["registration", "existing-user-verification"].includes(purpose))
            return badRequest(res);
        const result = await service.resend({
            sessionId: req.body.verificationId,
            purpose,
            authorize:
                purpose === "existing-user-verification"
                    ? (binding, transaction) => requirePendingUser(service, binding, transaction)
                    : undefined,
        });
        return res.status(202).json(verificationResponse(result));
    } catch (error) {
        return handleError(res, error);
    }
};

const completeRegistration = async (req, res) => {
    if (!hasOnly(req.body, ["registrationCredential", "name", "password", "confirmPassword"])) {
        return badRequest(res);
    }
    const { registrationCredential, name, password, confirmPassword } = req.body;
    if (
        !isCredential(registrationCredential) ||
        typeof name !== "string" ||
        !name.trim() ||
        name.trim().length > 100 ||
        newPasswordError(password) ||
        password !== confirmPassword
    ) {
        return res.status(400).json({
            message:
                "Provide a name and matching passwords of at least six characters and at most 72 bytes.",
        });
    }
    const transaction = await mongoose.startSession();
    try {
        let hash;
        let user;
        await transaction.withTransaction(async () => {
            const { email } = await serviceFor(req).consumeRegistrationToken({
                credential: registrationCredential,
                transaction,
            });
            if (await User.exists({ email }).session(transaction)) {
                const error = new Error("User already exists.");
                error.code = 11000;
                throw error;
            }
            hash ||= await bcrypt.hash(password, 10);
            [user] = await User.create(
                [
                    {
                        name: name.trim(),
                        email,
                        password: hash,
                        emailVerifiedAt: new Date(),
                    },
                ],
                { session: transaction }
            );
        });
        const safeUser = user.toObject();
        delete safeUser.password;
        delete safeUser.tokenVersion;
        return res.status(201).json({ message: "User Registered", user: safeUser });
    } catch (error) {
        return handleError(res, error);
    } finally {
        await transaction.endSession();
    }
};

module.exports = {
    startRegistration,
    loginWithVerification,
    confirmVerification,
    resendVerification,
    completeRegistration,
    serviceFor,
    badRequest,
    verificationResponse,
    handleError,
};

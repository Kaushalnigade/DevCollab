const crypto = require("node:crypto");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const { hasOnly, newPasswordError, normalizeEmail } = require("../utils/authInput");
const { normalizeIp, isCredential, isOtp, matchesDigest } = require("../services/otpSecurity");
const { OtpError, runTransaction, validSessionId } = require("../services/otpService");
const { createLoginLimiter } = require("../services/loginRateLimit");
const { invalidateAccountSessions } = require("../services/sessionVersion");
const { sendAccountSecurityEmail } = require("../services/otpEmailService");
const { disconnectUserSockets } = require("../utils/socket");
const {
    serviceFor,
    badRequest,
    verificationResponse,
    handleError: handleVerificationError,
} = require("./verificationController");

const RECOVERY = "password-recovery";
const EMAIL_CHANGE = "email-change";
const limitPasswordConfirmation = createLoginLimiter();
const handleError = (res, error) =>
    handleVerificationError(res, error, { includeRetryAfter: true });
const recoveryMessage = "If an eligible account exists, a verification code will be sent.";
const invalid = () =>
    new OtpError("OTP_INVALID", "The verification request is invalid or no longer active.");
const emailConflict = (res) => res.status(409).json({ message: "That email is already in use." });

const verifiedUser = (filter) =>
    User.findOne({ ...filter, emailVerifiedAt: { $type: "date" } }).select("+password");

const currentRecoveryUser = async (service, record, transaction) => {
    const query = verifiedUser({ _id: record.userId, email: record.email });
    const user = await (transaction ? query.session(transaction) : query);
    return user && matchesDigest(service.accountContext(user), record.accountContext) ? user : null;
};

const requireRecoveryUser = async (service, record, transaction) => {
    const user = await currentRecoveryUser(service, record, transaction);
    if (!user) throw invalid();
    return user;
};

const authorizeEmailChange = (service, requester) => async (record, transaction) => {
    const user = await verifiedUser({ _id: requester._id, email: requester.email }).session(
        transaction
    );
    if (
        !user ||
        user.tokenVersion !== requester.tokenVersion ||
        !matchesDigest(service.accountContext(user), record.accountContext)
    ) {
        throw invalid();
    }
    return user;
};

const afterAccountChange = (req, service, { userId, email, purpose }) => {
    disconnectUserSockets(userId);
    setImmediate(async () => {
        try {
            await service.reserveSecurityNotice();
            await (req.app.locals.sendAccountSecurityEmail || sendAccountSecurityEmail)({
                email,
                purpose,
            });
        } catch {
            console.error("Account security email could not be sent.");
        }
    });
};

const forgotPassword = async (req, res) => {
    if (!hasOnly(req.body, ["email"])) return badRequest(res);
    const email = normalizeEmail(req.body.email);
    if (!email) return badRequest(res);
    const service = serviceFor(req);
    try {
        await service.limitManagementRequests("recovery-start", req.ip);
        const user = await verifiedUser({ email });
        // Keep a normal challenge for all valid addresses, including unverified accounts.
        const record = {
            userId: user ? user._id.toString() : new mongoose.Types.ObjectId().toString(),
            email,
            accountContext: user
                ? service.accountContext(user)
                : crypto.randomBytes(32).toString("hex"),
        };
        const result = await service.createVerificationSession({
            email,
            purpose: RECOVERY,
            userId: record.userId,
            context: record.accountContext,
            ip: req.ip,
            recoveryRecipient: () => currentRecoveryUser(service, record),
        });
        return res.status(202).json({ ...verificationResponse(result), message: recoveryMessage });
    } catch (error) {
        return handleError(res, error);
    }
};

const verifyRecovery = async (req, res) => {
    if (!hasOnly(req.body, ["verificationId", "otp"])) return badRequest(res);
    const { verificationId, otp } = req.body;
    if (!validSessionId(verificationId) || !isOtp(otp)) return badRequest(res);
    const service = serviceFor(req);
    try {
        await service.limitManagementRequests("recovery-verify", req.ip);
        const result = await service.verify({
            sessionId: verificationId,
            purpose: RECOVERY,
            otp,
            onVerified: (binding) => requireRecoveryUser(service, binding, binding.transaction),
        });
        return res
            .status(200)
            .json({ resetCredential: result.credential, expiresAt: result.expiresAt });
    } catch (error) {
        return handleError(res, error);
    }
};

const resendRecovery = async (req, res) => {
    if (!hasOnly(req.body, ["verificationId"]) || !validSessionId(req.body.verificationId)) {
        return badRequest(res);
    }
    const service = serviceFor(req);
    try {
        await service.limitManagementRequests("recovery-resend", req.ip);
        const result = await service.resend({
            sessionId: req.body.verificationId,
            purpose: RECOVERY,
            recoveryRecipient: (record) => currentRecoveryUser(service, record),
        });
        return res.status(202).json({ ...verificationResponse(result), message: recoveryMessage });
    } catch (error) {
        return handleError(res, error);
    }
};

const resetPassword = async (req, res) => {
    if (!hasOnly(req.body, ["resetCredential", "password", "confirmPassword"]))
        return badRequest(res);
    const { resetCredential, password, confirmPassword } = req.body;
    if (!isCredential(resetCredential)) return badRequest(res);
    const message =
        newPasswordError(password) || (password !== confirmPassword && "Passwords do not match.");
    if (message) return res.status(400).json({ message });
    const service = serviceFor(req);
    try {
        await service.limitManagementRequests("password-reset", req.ip);
        let hash;
        const result = await runTransaction(async (transaction) => {
            const record = await service.consumeRecoveryToken({
                credential: resetCredential,
                transaction,
            });
            const user = await requireRecoveryUser(service, record, transaction);
            hash ||= await bcrypt.hash(password, 10);
            user.password = hash;
            invalidateAccountSessions(user);
            await user.save({ session: transaction });
            const account = { userId: user._id, email: user.email };
            await service.invalidateAccountChallenges({
                userId: account.userId,
                emails: [account.email],
                exceptSession: record._id,
                transaction,
            });
            return account;
        });
        res.json({ message: "Password reset. Sign in with your new password." });
        afterAccountChange(req, service, { ...result, purpose: RECOVERY });
    } catch (error) {
        return handleError(res, error);
    }
};

const requestEmailChange = async (req, res) => {
    if (!hasOnly(req.body, ["newEmail", "currentPassword"])) return badRequest(res);
    const { currentPassword } = req.body;
    const newEmail = normalizeEmail(req.body.newEmail);
    const requester = req.user;
    if (!newEmail || typeof currentPassword !== "string" || !currentPassword)
        return badRequest(res);
    if (newEmail === requester.email) {
        return res.status(400).json({ message: "Enter a different email address." });
    }
    const service = serviceFor(req);
    try {
        const ip = normalizeIp(req.ip);
        if (!ip) return badRequest(res);
        const ticket = await (req.app.locals.loginLimiter || limitPasswordConfirmation)({
            ip,
            email: requester.email,
        });
        if (ticket.retryAfter) {
            return res
                .set("Retry-After", String(ticket.retryAfter))
                .status(429)
                .json({ message: "Too many password attempts. Please try again later." });
        }
        const user = await verifiedUser({ _id: requester._id, email: requester.email });
        if (!user || user.tokenVersion !== requester.tokenVersion) throw invalid();
        if (!(await bcrypt.compare(currentPassword, user.password))) {
            return res.status(400).json({ message: "Current password is incorrect." });
        }
        await ticket.releaseAccount();
        const userId = user._id.toString();
        await service.limitManagementRequests("email-change-start", ip, userId);
        if (await User.exists({ email: newEmail })) return emailConflict(res);
        const result = await service.createVerificationSession({
            email: newEmail,
            purpose: EMAIL_CHANGE,
            userId,
            ip,
            context: service.accountContext(user),
        });
        return res.status(202).json(verificationResponse(result));
    } catch (error) {
        return handleError(res, error);
    }
};

const resendEmailChange = async (req, res) => {
    if (!hasOnly(req.body, ["verificationId"]) || !validSessionId(req.body.verificationId)) {
        return badRequest(res);
    }
    const service = serviceFor(req);
    const userId = req.user._id.toString();
    try {
        await service.limitManagementRequests("email-change-resend", req.ip, userId);
        const result = await service.resend({
            sessionId: req.body.verificationId,
            purpose: EMAIL_CHANGE,
            userId,
            authorize: authorizeEmailChange(service, req.user),
        });
        return res.status(202).json(verificationResponse(result));
    } catch (error) {
        return handleError(res, error);
    }
};

const confirmEmailChange = async (req, res) => {
    if (!hasOnly(req.body, ["verificationId", "otp"])) return badRequest(res);
    const { verificationId, otp } = req.body;
    if (!validSessionId(verificationId) || !isOtp(otp)) return badRequest(res);
    const service = serviceFor(req);
    const userId = req.user._id.toString();
    try {
        await service.limitManagementRequests("email-change-verify", req.ip, userId);
        const result = await service.verify({
            sessionId: verificationId,
            purpose: EMAIL_CHANGE,
            otp,
            userId,
            authorize: authorizeEmailChange(service, req.user),
            onVerified: async ({
                email,
                time,
                sessionId,
                authorizedAccount: user,
                transaction,
            }) => {
                if (await User.exists({ email }).session(transaction)) {
                    throw new OtpError("EMAIL_IN_USE", "That email is already in use.");
                }
                const previousEmail = user.email;
                user.email = email;
                user.emailVerifiedAt = time;
                invalidateAccountSessions(user);
                await user.save({ session: transaction });
                await service.invalidateAccountChallenges({
                    userId,
                    emails: [previousEmail, email],
                    exceptSession: sessionId,
                    transaction,
                });
                return { email, previousEmail };
            },
        });
        res.json({
            message: "Email changed. Sign in with your new email.",
            email: result.account.email,
        });
        afterAccountChange(req, service, {
            userId,
            email: result.account.previousEmail,
            purpose: EMAIL_CHANGE,
        });
    } catch (error) {
        if (error.code === "EMAIL_IN_USE" || error.code === 11000) return emailConflict(res);
        return handleError(res, error);
    }
};

module.exports = {
    forgotPassword,
    verifyRecovery,
    resendRecovery,
    resetPassword,
    requestEmailChange,
    resendEmailChange,
    confirmEmailChange,
};

const mongoose = require("mongoose");

const OTP_PURPOSES = Object.freeze([
    "registration",
    "existing-user-verification",
    "password-recovery",
    "email-change",
]);

const schema = new mongoose.Schema(
    {
        _id: { type: String, required: true },
        email: { type: String, required: true },
        purpose: { type: String, enum: OTP_PURPOSES, required: true },
        userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        accountContext: { type: String, select: false },
        status: {
            type: String,
            enum: ["pending", "active", "verified", "consumed", "invalidated", "locked"],
            required: true,
        },
        challengeId: { type: String, select: false },
        otpDigest: { type: String, select: false },
        previousOtpDigests: { type: [String], default: [], select: false },
        otpExpiresAt: Date,
        expiresAt: { type: Date, required: true },
        failedAttempts: { type: Number, default: 0 },
        resendCount: { type: Number, default: 0 },
        lastSentAt: Date,
        verifiedAt: Date,
    },
    { timestamps: true, autoIndex: false, autoCreate: false }
);

schema.index({ email: 1, purpose: 1, status: 1 });
schema.index({ userId: 1, status: 1 });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("OtpVerificationSession", schema);
module.exports.OTP_PURPOSES = OTP_PURPOSES;

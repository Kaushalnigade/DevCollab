const mongoose = require("mongoose");

const schema = new mongoose.Schema(
    {
        digest: { type: String, required: true, unique: true, select: false },
        verificationSessionId: { type: String, required: true, unique: true },
        email: { type: String, required: true },
        purpose: { type: String, enum: ["registration", "password-recovery"], required: true },
        expiresAt: { type: Date, required: true },
        consumedAt: { type: Date, default: null },
    },
    { timestamps: true, autoIndex: false, autoCreate: false }
);

schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("OtpRegistrationCredential", schema);

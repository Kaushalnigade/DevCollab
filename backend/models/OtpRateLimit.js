const mongoose = require("mongoose");

const schema = new mongoose.Schema(
    {
        _id: { type: String, required: true },
        count: { type: Number, default: 0 },
        revision: { type: Number, default: 0 },
        sendTimes: { type: [Date], default: [] },
        failureTimes: { type: [Date], default: [] },
        expiresAt: { type: Date, required: true },
    },
    { timestamps: true, autoIndex: false, autoCreate: false }
);

schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("OtpRateLimit", schema);

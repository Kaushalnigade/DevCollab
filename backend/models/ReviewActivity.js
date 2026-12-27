const mongoose = require("mongoose");

const reviewActivitySchema = new mongoose.Schema(
    {
        review: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Review",
            required: true,
        },

        performedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },

        action: {
            type: String,
            enum: ["Review Created", "Status Changed", "AI Review Generated", "Comment Added"],
            required: true,
        },

        oldStatus: {
            type: String,
            default: null,
        },

        newStatus: {
            type: String,
            default: null,
        },
    },
    {
        timestamps: true,
    }
);

reviewActivitySchema.index({ review: 1, createdAt: 1 });

module.exports = mongoose.model("ReviewActivity", reviewActivitySchema);

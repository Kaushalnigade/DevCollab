const mongoose = require("mongoose");

const aiReviewHistorySchema = new mongoose.Schema(
    {
        review: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Review",
            required: true,
        },

        file: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "File",
            required: true,
        },

        reviewedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },

        aiReview: {
            summary: {
                type: String,
                default: "",
            },

            issues: [
                {
                    category: {
                        type: String,
                        enum: [
                            "Bug",
                            "Code Quality",
                            "Security",
                            "Performance",
                            "Best Practice",
                        ],
                        required: true,
                    },

                    severity: {
                        type: String,
                        enum: [
                            "Critical",
                            "High",
                            "Medium",
                            "Low",
                            "Info",
                        ],
                        required: true,
                    },

                    issue: {
                        type: String,
                        required: true,
                    },

                    explanation: {
                        type: String,
                        default: "",
                    },

                    suggestedFix: {
                        type: String,
                        default: "",
                    },

                    lineNumber: {
                        type: Number,
                        default: null,
                    },
                },
            ],
        },
    },
    {
        timestamps: true,
    }
);

module.exports = mongoose.model(
    "AIReviewHistory",
    aiReviewHistorySchema
);
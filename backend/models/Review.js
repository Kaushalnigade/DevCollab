const mongoose = require("mongoose");

const reviewSchema = new mongoose.Schema(
    {
        title: {
            type: String,
            required: true,
        },

        description: {
            type: String,
            required: true,
        },

        project: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Project",
            required: true,
        },

        team: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Team",
        },

        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },

        clientRequestId: { type: String, unique: true, sparse: true, trim: true },

        status: {
            type: String,
            enum: ["Open", "Approved", "Changes Requested"],
            default: "Open",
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
                        enum: ["Bug", "Code Quality", "Security", "Performance", "Best Practice"],
                        required: true,
                    },

                    severity: {
                        type: String,
                        enum: ["Critical", "High", "Medium", "Low", "Info"],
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

reviewSchema.index({ project: 1, team: 1, createdAt: 1 });

module.exports = mongoose.model("Review", reviewSchema);

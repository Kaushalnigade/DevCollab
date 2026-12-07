const mongoose = require("mongoose");

const fileSchema = new mongoose.Schema(
    {
        project: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Project",
            required: true,
        },

        team: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Team",
        },

        uploadedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },

        clientUploadId: { type: String, unique: true, sparse: true, trim: true, maxlength: 300 },

        fileName: {
            type: String,
            required: true,
        },

        originalName: {
            type: String,
            required: true,
        },

        fileType: {
            type: String,
            required: true,
        },

        fileSize: {
            type: Number,
            required: true,
        },

        aiReviewLockToken: {
            type: String,
            select: false,
        },

        aiReviewLockStartedAt: {
            type: Date,
            select: false,
        },

        fileUrl: {
            type: String,
            required: true,
        },
    },
    {
        timestamps: true,
    }
);

module.exports = mongoose.model("File", fileSchema);

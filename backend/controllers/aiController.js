const crypto = require("crypto");
const File = require("../models/File");
const { resolveStoredUpload } = require("../config/uploadStorage");
const Review = require("../models/Review");
const AIReviewHistory = require("../models/AIReviewHistory");
const ReviewActivity = require("../models/ReviewActivity");
const { emitToReview } = require("../utils/socket");
const { isProjectMember } = require("../utils/projectAccess");
const { notifyProjectMembers } = require("../utils/notifications");
const {
    getSourceFileSizeBytes,
    readSourceCode,
    reviewCode,
    reviewLargeCode,
} = require("../services/aiService");
const { countSourceLines, getAiReviewLimits } = require("../config/aiReviewLimits");

const CHUNK_SIZE = 200;
const LOCK_STALE_AFTER_MS = 30 * 60 * 1000;

const getProviderStatus = (error) => {
    const candidates = [error?.status, error?.statusCode, error?.code, error?.response?.status];

    for (const candidate of candidates) {
        const numericStatus = Number.parseInt(String(candidate), 10);
        if (numericStatus === 429 || numericStatus === 503) {
            return numericStatus;
        }
    }

    const errorText = [error?.status, error?.code, error?.message].join(" ");

    if (/\b429\b|RESOURCE_EXHAUSTED|TOO_MANY_REQUESTS/i.test(errorText)) {
        return 429;
    }

    if (/\b503\b|UNAVAILABLE/i.test(errorText)) {
        return 503;
    }

    return null;
};

const getProviderErrorMessage = (status) => {
    if (status === 429) {
        return "Gemini is receiving too many requests right now. Please wait a moment and try again.";
    }

    if (status === 503) {
        return "Gemini is temporarily busy. Please wait a moment and try the AI review again.";
    }

    return null;
};

const acquireAiReviewLock = async (fileId, lockToken) => {
    const staleBefore = new Date(Date.now() - LOCK_STALE_AFTER_MS);

    return File.updateOne(
        {
            _id: fileId,
            $or: [
                { aiReviewLockStartedAt: { $exists: false } },
                { aiReviewLockStartedAt: { $lt: staleBefore } },
            ],
        },
        {
            $set: {
                aiReviewLockToken: lockToken,
                aiReviewLockStartedAt: new Date(),
            },
        }
    );
};

const releaseAiReviewLock = async (fileId, lockToken) => {
    try {
        await File.updateOne(
            {
                _id: fileId,
                aiReviewLockToken: lockToken,
            },
            {
                $unset: {
                    aiReviewLockToken: 1,
                    aiReviewLockStartedAt: 1,
                },
            }
        );
    } catch (error) {
        console.error("Failed to release AI review lock:", error.message);
    }
};

const reviewFileWithAI = async (req, res, dependencies = {}) => {
    const aiReviewService = dependencies.aiReviewService || {
        getSourceFileSizeBytes,
        readSourceCode,
        reviewCode,
        reviewLargeCode,
    };
    const emitReviewEvent = dependencies.emitToReview || emitToReview;
    const notifyMembers = dependencies.notifyProjectMembers || notifyProjectMembers;
    let lockToken;

    try {
        const { fileId, reviewId } = req.params;
        const file = await File.findById(fileId);

        if (!file) {
            return res.status(404).json({ message: "File not found" });
        }

        const review = await Review.findById(reviewId);

        if (!review) {
            return res.status(404).json({ message: "Review not found" });
        }

        if (file.project.toString() !== review.project.toString()) {
            return res.status(400).json({
                message: "File and review belong to different projects",
            });
        }

        if (file.team && review.team && file.team.toString() !== review.team.toString()) {
            return res.status(400).json({
                message: "File and review belong to different project teams",
            });
        }

        if (!(await isProjectMember(review.project, req.user._id))) {
            return res.status(403).json({
                message: "You are not a member of this project",
            });
        }

        const previousHistory = await AIReviewHistory.findOne({
            review: review._id,
            file: file._id,
        }).sort({ createdAt: -1 });

        if (previousHistory) {
            return res.status(200).json({
                message: "This file already has a completed AI review",
                review: {
                    id: review._id,
                    title: review.title,
                    aiReview: review.aiReview,
                    historyId: previousHistory._id,
                },
            });
        }

        const limits = getAiReviewLimits();
        const sourcePath = resolveStoredUpload(file, req.app?.locals.uploadDirectory);
        const sourceFileSizeBytes = aiReviewService.getSourceFileSizeBytes(sourcePath);

        if (sourceFileSizeBytes > limits.maxFileSizeBytes) {
            return res.status(413).json({
                message:
                    "This file is " +
                    (sourceFileSizeBytes / 1024).toFixed(1) +
                    " KB. AI reviews support files up to " +
                    limits.maxFileSizeKB +
                    " KB.",
            });
        }

        const code = aiReviewService.readSourceCode(sourcePath);
        const sourceLineCount = countSourceLines(code);

        if (sourceLineCount > limits.maxLines) {
            return res.status(413).json({
                message:
                    "This file has " +
                    sourceLineCount +
                    " lines. AI reviews support up to " +
                    limits.maxLines +
                    " lines.",
            });
        }

        lockToken = crypto.randomUUID();
        const lockResult = await acquireAiReviewLock(file._id, lockToken);

        if (lockResult.matchedCount !== 1) {
            lockToken = null;
            return res.status(409).json({
                message:
                    "An AI review is already running for this file. Please wait for it to finish.",
            });
        }

        try {
            const totalLines = code.split("\n").length;
            let aiReview;

            if (totalLines <= CHUNK_SIZE) {
                aiReview = await aiReviewService.reviewCode(code);
            } else {
                aiReview = await aiReviewService.reviewLargeCode(code);
            }

            review.aiReview = aiReview;
            await review.save();

            const history = await AIReviewHistory.create({
                review: review._id,
                file: file._id,
                reviewedBy: req.user._id,
                source: {
                    name: file.originalName,
                    contentHash: crypto.createHash("sha256").update(code).digest("hex"),
                    lineCount: sourceLineCount,
                },
                aiReview,
            });

            await ReviewActivity.create({
                review: review._id,
                performedBy: req.user._id,
                action: "AI Review Generated",
            });

            void notifyMembers({
                projectId: review.project,
                sender: req.user._id,
                type: "ai_review",
                message: "AI review completed for " + file.originalName,
                link: "/reviews/" + review._id + "#file-" + file._id,
                includeSender: true,
            }).catch((error) => {
                console.error("AI review notification failed:", error.message);
            });

            await emitReviewEvent(review._id, "aiReviewCompleted", {
                reviewId: review._id,
                fileId: file._id,
                fileName: file.originalName,
                aiReview: review.aiReview,
            });

            return res.status(200).json({
                message: "AI review generated and saved successfully",
                review: {
                    id: review._id,
                    title: review.title,
                    aiReview: review.aiReview,
                    historyId: history._id,
                },
            });
        } finally {
            await releaseAiReviewLock(file._id, lockToken);
        }
    } catch (error) {
        if (error.code === "ENOENT") {
            return res.status(404).json({ message: "Stored file not found" });
        }

        const providerStatus = getProviderStatus(error);
        const providerMessage = getProviderErrorMessage(providerStatus);

        if (providerMessage) {
            return res.status(providerStatus).json({ message: providerMessage });
        }

        console.error("AI review request failed.");
        return res.status(500).json({ message: "Unable to complete AI review." });
    }
};

module.exports = {
    reviewFileWithAI,
    getProviderStatus,
    getProviderErrorMessage,
};

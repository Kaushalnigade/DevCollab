const File = require("../models/File");
const Review = require("../models/Review");
const Notification = require("../models/Notification");
const AIReviewHistory = require("../models/AIReviewHistory");
const ReviewActivity = require("../models/ReviewActivity");
const { getIO } = require("../utils/socket");
const { isProjectMember } = require("../utils/projectAccess");
const { userRoom, reviewRoom } = require("../utils/socketRooms");

const {
    readSourceCode,
    reviewCode,
    reviewLargeCode,
} = require("../services/aiService");


const reviewFileWithAI = async (req, res) => {

    try {

        const { fileId, reviewId } = req.params;

        // Find uploaded file
        const file = await File.findById(fileId);

        if (!file) {
            return res.status(404).json({
                message: "File not found",
            });
        }

        // Find review
        const review = await Review.findById(reviewId);

        if (!review) {
            return res.status(404).json({
                message: "Review not found",
            });
        }

        // Make sure file and review belong to the same project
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
            return res.status(403).json({ message: "You are not a member of this project" });
        }

        // Read source code
        const code = readSourceCode(file.fileUrl);

        // Send code to Gemini
        const MAX_LINES = 200;

        const totalLines = code.split("\n").length;

        let aiReview;

        if (totalLines <= MAX_LINES) {

            aiReview = await reviewCode(code);

        } else {

        aiReview = await reviewLargeCode(code);

        }

        // Save latest AI review in Review
        review.aiReview = aiReview;

        await review.save();

        // Save AI review in history
        const history = await AIReviewHistory.create({
            review: review._id,
            file: file._id,
            reviewedBy: req.user._id,
            aiReview: aiReview,
        });

        await ReviewActivity.create({
            review: review._id,
            performedBy: req.user._id,
            action: "AI Review Generated",
        });

        const notification = await Notification.create({
        recipient: req.user._id,
        sender: req.user._id,
        type: "ai_review",
        message: `AI review completed for ${file.originalName}`,
        });

        const io = getIO();

        // Send notification to the user
        io.to(userRoom(req.user._id)).emit(
        "newNotification",
        notification
        );

        // Send AI review result to everyone in the review room
        io.to(reviewRoom(review._id)).emit(
        "aiReviewCompleted",
        {
            reviewId: review._id,
            fileId: file._id,
            fileName: file.originalName,
            aiReview: review.aiReview,
        }
        );

        // Return result
        res.status(200).json({
        message: "AI review generated, saved, and notification created successfully",

        review: {
            id: review._id,
            title: review.title,
            aiReview: review.aiReview,
            historyId: history._id,
        },

        notification: {
            id: notification._id,
            type: notification.type,
            message: notification.message,
        },
    });

    } catch (error) {

        console.error("AI Review Error:", error);

        res.status(500).json({
            message: error.message,
        });

    }
};


module.exports = {
    reviewFileWithAI,
};
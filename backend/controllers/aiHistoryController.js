const AIReviewHistory = require("../models/AIReviewHistory");
const Review = require("../models/Review");

const getReviewHistory = async (req, res) => {
    try {
        const { reviewId } = req.params;

        // Check whether review exists
        const review = await Review.findById(reviewId).populate({
            path: "project",
            populate: {
            path: "team",
            select: "members",
            },
        });

        if (!review) {
            return res.status(404).json({
            message: "Review not found",
            });
        }

        const isMember = review.project.team.members.some(
            (member) => member.toString() === req.user._id.toString()
        );

        if (!isMember) {
            return res.status(403).json({
            message: "You are not a member of this project",
            });
        }

        // Get all AI review history records
        const history = await AIReviewHistory.find({
            review: reviewId,
        })
            .populate("file", "originalName fileName fileType")
            .populate("reviewedBy", "name email")
            .sort({ createdAt: -1 });

        return res.status(200).json({
            reviewId: reviewId,
            count: history.length,
            history: history,
        });

    } catch (error) {
        console.error("Get AI review history error:", error);

        return res.status(500).json({
            message: "Failed to fetch AI review history",
            error: error.message,
        });
    }
};

const getSingleReviewHistory = async (req, res) => {
    try {
        const { reviewId, historyId } = req.params;

        const review = await Review.findById(reviewId).populate({
            path: "project",
            populate: {
                path: "team",
                select: "members",
            },
        });

        if (!review) {
            return res.status(404).json({
                message: "Review not found",
            });
        }

        const isMember = review.project.team.members.some(
            (member) => member.toString() === req.user._id.toString()
        );

        if (!isMember) {
            return res.status(403).json({
                message: "You are not a member of this project",
            });
        }

        const history = await AIReviewHistory.findOne({
            _id: historyId,
            review: reviewId,
        })
            .populate("file", "originalName fileName fileType")
            .populate("reviewedBy", "name email");

        if (!history) {
            return res.status(404).json({
                message: "AI review history not found",
            });
        }

        return res.status(200).json({
            history: history,
        });

    } catch (error) {
        console.error("Get single AI review history error:", error);

        return res.status(500).json({
            message: "Failed to fetch AI review history",
            error: error.message,
        });
    }
};

module.exports = {
    getReviewHistory,
    getSingleReviewHistory,
};
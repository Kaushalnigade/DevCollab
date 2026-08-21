const AIReviewHistory = require("../models/AIReviewHistory");
const Review = require("../models/Review");

const getReviewHistory = async (req, res) => {
    try {
        const { reviewId } = req.params;

        // Check whether review exists
        const review = await Review.findById(reviewId);

        if (!review) {
            return res.status(404).json({
                message: "Review not found",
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

module.exports = {
    getReviewHistory,
};
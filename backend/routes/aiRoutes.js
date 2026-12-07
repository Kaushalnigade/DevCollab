const express = require("express");
const { protect } = require("../middleware/authMiddleware");
const { reviewFileWithAI } = require("../controllers/aiController");

const createAiRouter = ({
    testMode = false,
    aiReviewService,
    notifyProjectMembers,
    emitToReview,
} = {}) => {
    if (testMode && (!aiReviewService || process.env.DEVCOLLAB_TEST_MODE !== "1")) {
        throw new Error("Integration tests must provide an explicit AI review mock");
    }

    const router = express.Router();
    const reviewHandler = (req, res) =>
        reviewFileWithAI(req, res, {
            aiReviewService,
            notifyProjectMembers,
            emitToReview,
        });

    router.post("/files/:fileId/reviews/:reviewId", protect, reviewHandler);
    return router;
};

module.exports = createAiRouter;

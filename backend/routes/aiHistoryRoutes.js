const express = require("express");

const {
    getReviewHistory,
    getSingleReviewHistory,
} = require("../controllers/aiHistoryController");

const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.get(
    "/:reviewId/:historyId",
    protect,
    getSingleReviewHistory
);

module.exports = router;
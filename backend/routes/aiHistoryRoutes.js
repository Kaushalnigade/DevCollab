const express = require("express");

const {
    getReviewHistory,
} = require("../controllers/aiHistoryController");

const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.get(
    "/:reviewId",
    protect,
    getReviewHistory
);

module.exports = router;
const express = require("express");

const {
    getReviewHistory,
    getSingleReviewHistory,
} = require("../controllers/aiHistoryController");

const { protect } = require("../middleware/authMiddleware");

const router = express.Router();


// GET SINGLE AI REVIEW HISTORY
router.get(
    "/:reviewId/:historyId",
    protect,
    getSingleReviewHistory
);


// GET ALL AI REVIEW HISTORY
router.get(
    "/:reviewId",
    protect,
    getReviewHistory
);


module.exports = router;
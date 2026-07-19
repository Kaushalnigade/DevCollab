const express = require("express");

const { createReview,
        getReviews,
        getReviewById,
        updateReviewStatus,
        } = require("../controllers/reviewController");

const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.post("/", protect, createReview);

router.get("/project/:projectId", protect, getReviews);

router.get("/:id", protect, getReviewById);

router.patch("/:id/status", protect, updateReviewStatus);

module.exports = router;
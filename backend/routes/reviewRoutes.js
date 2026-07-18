const express = require("express");

const { createReview,
        getReviews,
        getReviewById
        } = require("../controllers/reviewController");

const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.post("/", protect, createReview);

router.get("/project/:projectId", protect, getReviews);

router.get("/:id", protect, getReviewById);

module.exports = router;
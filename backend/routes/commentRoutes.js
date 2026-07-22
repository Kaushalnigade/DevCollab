const express = require("express");

const {
  createComment,
  getCommentsByReview,
} = require("../controllers/commentController");

const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.post("/", protect, createComment);

router.get("/review/:reviewId", protect, getCommentsByReview);

module.exports = router;
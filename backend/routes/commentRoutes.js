const express = require("express");

const {
  createComment,
  getCommentsByReview,
  updateComment,
} = require("../controllers/commentController");

const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.post("/", protect, createComment);

router.get("/review/:reviewId", protect, getCommentsByReview);

router.patch("/:id", protect, updateComment);

module.exports = router;
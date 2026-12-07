const express = require("express");

const {
    createComment,
    getCommentsByReview,
    updateComment,
    deleteComment,
} = require("../controllers/commentController");

const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.post("/", protect, createComment);

router.get("/review/:reviewId", protect, getCommentsByReview);

router.patch("/:id", protect, updateComment);

router.delete("/:id", protect, deleteComment);

module.exports = router;

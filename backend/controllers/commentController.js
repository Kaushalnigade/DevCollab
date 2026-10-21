const { getIO } = require("../utils/socket");

const Comment = require("../models/Comment");
const Review = require("../models/Review");
const ReviewActivity = require("../models/ReviewActivity");

const createComment = async (req, res) => {
  try {
    const { content, reviewId } = req.body;

    const review = await Review.findById(reviewId);

    if (!review) {
      return res.status(404).json({
        message: "Review not found",
      });
    }

    const comment = await Comment.create({
      content,
      review: reviewId,
      createdBy: req.user._id,
    });

    await ReviewActivity.create({
      review: reviewId,
      performedBy: req.user._id,
      action: "Comment Added",
    });

    const io = getIO();

    const populatedComment = await Comment.findById(comment._id)
    .populate("createdBy", "name email");

    io.to(reviewId.toString()).emit(
      "newComment",
      populatedComment
    );

    res.status(201).json(comment);

  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

const getCommentsByReview = async (req, res) => {
  try {
    const { reviewId } = req.params;

    const review = await Review.findById(reviewId);

    if (!review) {
      return res.status(404).json({
        message: "Review not found",
      });
    }

    const comments = await Comment.find({
      review: reviewId,
    })
      .populate("createdBy", "name email")
      .sort({ createdAt: 1 });

    res.status(200).json(comments);

  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};


const updateComment = async (req, res) => {
  try {
    const { content } = req.body;

    if (typeof content !== "string" || !content.trim()) {
      return res.status(400).json({
        message: "Comment content is required",
      });
    }

    const comment = await Comment.findById(req.params.id);

    if (!comment) {
      return res.status(404).json({
        message: "Comment not found",
      });
    }

    // Only the comment author can edit it.
    if (comment.createdBy.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        message: "You can only edit your own comments",
      });
    }

    comment.content = content.trim();
    await comment.save();

    const updatedComment = await Comment.findById(comment._id)
      .populate("createdBy", "name email");

    res.status(200).json(updatedComment);
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};



const deleteComment = async (req, res) => {
  try {
    const comment = await Comment.findById(req.params.id);

    if (!comment) {
      return res.status(404).json({
        message: "Comment not found",
      });
    }

    // Only the comment author can delete it.
    if (comment.createdBy.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        message: "You can only delete your own comments",
      });
    }

    await Comment.findByIdAndDelete(comment._id);

    res.status(200).json({
      message: "Comment deleted successfully",
    });
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};


module.exports = {
  createComment,
  getCommentsByReview,
  updateComment,
  deleteComment,
};
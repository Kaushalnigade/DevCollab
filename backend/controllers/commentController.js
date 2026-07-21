const Comment = require("../models/Comment");
const Review = require("../models/Review");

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

    res.status(201).json(comment);

  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

module.exports = {
  createComment,
};
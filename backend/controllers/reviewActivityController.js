const ReviewActivity = require("../models/ReviewActivity");
const Review = require("../models/Review");
const Project = require("../models/Project");
const Team = require("../models/Team");

const getReviewActivity = async (req, res) => {
  try {
    const review = await Review.findById(req.params.id);

    if (!review) {
      return res.status(404).json({
        message: "Review not found",
      });
    }

    const project = await Project.findById(review.project);

    if (!project) {
      return res.status(404).json({
        message: "Project not found",
      });
    }

    const team = await Team.findById(project.team);

    if (!team) {
      return res.status(404).json({
        message: "Team not found",
      });
    }

    const isMember = team.members.some(
      (member) => member.toString() === req.user._id.toString()
    );

    if (!isMember) {
      return res.status(403).json({
        message: "You are not a member of this project",
      });
    }

    const activities = await ReviewActivity.find({
      review: review._id,
    })
      .populate("performedBy", "name email")
      .sort({ createdAt: -1 });

    res.status(200).json({
      reviewId: review._id,
      count: activities.length,
      activities,
    });

  } catch (error) {
    res.status(500).json({
      message: "Failed to fetch review activity",
      error: error.message,
    });
  }
};

module.exports = {
  getReviewActivity,
};
const Project = require("../models/Project");
const Review = require("../models/Review");

const createReview = async (req, res) => {
  try {
    const { title, description, projectId } = req.body;

    const project = await Project.findById(projectId);

    if (!project) {
      return res.status(404).json({
        message: "Project not found",
      });
    }

    const review = await Review.create({
      title,
      description,
      project: projectId,
      createdBy: req.user._id,
    });

    res.status(201).json(review);

  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

module.exports = {
  createReview,
};
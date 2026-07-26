const Activity = require("../models/Activity");
const Team = require("../models/Team");

// CREATE ACTIVITY
const createActivity = async (req, res) => {
  try {
    const { teamId, projectId, action, metadata } = req.body;

    const team = await Team.findById(teamId);

    if (!team) {
      return res.status(404).json({
        message: "Team not found",
      });
    }

    const activity = await Activity.create({
      user: req.user._id,
      team: teamId,
      project: projectId || null,
      action,
      metadata: metadata || {},
    });

    res.status(201).json({
      message: "Activity created successfully",
      activity,
    });
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

module.exports = {
  createActivity,
};
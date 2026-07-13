const Project = require("../models/Project");
const Team = require("../models/Team");

const createProject = async (req, res) => {
  try {
    const { name, description, teamId } = req.body;

    const team = await Team.findById(teamId);

    if (!team) {
      return res.status(404).json({
        message: "Team not found",
      });
    }

    if (!team.members.includes(req.user._id)) {
      return res.status(403).json({
        message: "You are not a member of this team",
      });
    }

    const project = await Project.create({
      name,
      description,
      team: teamId,
      createdBy: req.user._id,
    });

    res.status(201).json({
      message: "Project created successfully",
      project,
    });

  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

module.exports = {
  createProject,
};
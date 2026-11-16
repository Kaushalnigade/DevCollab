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

const getProjects = async (req, res) => {
  try {

    const teams = await Team.find({
      members: req.user._id,
    });

    const teamIds = teams.map((team) => team._id);

    const projects = await Project.find({
      team: { $in: teamIds },
    })
      .populate("team", "name")
      .populate("createdBy", "name email");

    res.status(200).json(projects);

  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

const getProjectById = async (req, res) => {
  try {

    const project = await Project.findById(req.params.id)
      .populate("team", "name")
      .populate("createdBy", "name email");

    if (!project) {
      return res.status(404).json({
        message: "Project not found",
      });
    }

    const team = await Team.findById(project.team._id);

    if (!team.members.includes(req.user._id)) {
      return res.status(403).json({
        message: "You are not authorized to view this project",
      });
    }

    res.status(200).json(project);

  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

const updateProject = async (req, res) => {
  try {
    const { name, description } = req.body;

    const project = await Project.findById(req.params.id);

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

    if (!team.members.includes(req.user._id)) {
      return res.status(403).json({
        message: "You are not authorized to update this project",
      });
    }

    if (typeof name === "string" && name.trim()) {
      project.name = name.trim();
    }

    if (Object.prototype.hasOwnProperty.call(req.body, "description")) {
      project.description = typeof description === "string" ? description.trim() : "";
    }

    await project.save();

    res.status(200).json({
      message: "Project updated successfully",
      project,
    });

  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

const deleteProject = async (req, res) => {
  try {
    const project = await Project.findById(req.params.id);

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

    if (!team.members.includes(req.user._id)) {
      return res.status(403).json({
        message: "You are not authorized to delete this project",
      });
    }

    await Project.findByIdAndDelete(req.params.id);

    res.status(200).json({
      message: "Project deleted successfully",
    });

  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

module.exports = {
  createProject,
  getProjects,
  getProjectById,
  updateProject,
  deleteProject,
};
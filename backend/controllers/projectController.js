const Project = require("../models/Project");
const Team = require("../models/Team");
const { isTeamMember, isProjectMember } = require("../utils/projectAccess");

const createProject = async (req, res) => {
  try {
    const { name, description, teamId } = req.body;
    const team = await Team.findById(teamId);
    if (!team) return res.status(404).json({ message: "Team not found" });
    if (!(await isTeamMember(team._id, req.user._id))) {
      return res.status(403).json({ message: "You are not a member of this team" });
    }
    if (typeof name !== "string" || !name.trim()) {
      return res.status(400).json({ message: "Project name is required" });
    }

    const project = await Project.create({
      name: name.trim(),
      description: typeof description === "string" ? description.trim() : "",
      team: team._id,
      createdBy: req.user._id,
    });
    return res.status(201).json({ message: "Project created successfully", project });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const getProjects = async (req, res) => {
  try {
    const teamIds = await Team.find({
      $or: [{ createdBy: req.user._id }, { members: req.user._id }],
    }).distinct("_id");
    const projects = await Project.find({ team: { $in: teamIds } })
      .populate("team", "name")
      .populate("createdBy", "name email")
      .sort({ updatedAt: -1 });
    return res.status(200).json(projects);
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const getProjectById = async (req, res) => {
  try {
    const project = await Project.findById(req.params.id)
      .populate("team", "name")
      .populate("createdBy", "name email");
    if (!project) return res.status(404).json({ message: "Project not found" });
    if (!(await isProjectMember(project, req.user._id))) {
      return res.status(403).json({ message: "You are not authorized to view this project" });
    }
    return res.status(200).json(project);
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const updateProject = async (req, res) => {
  try {
    const { name, description } = req.body;
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ message: "Project not found" });
    if (!(await isProjectMember(project, req.user._id))) {
      return res.status(403).json({ message: "You are not authorized to update this project" });
    }
    if (name !== undefined) {
      if (typeof name !== "string" || !name.trim()) {
        return res.status(400).json({ message: "Project name cannot be empty" });
      }
      project.name = name.trim();
    }
    if (Object.prototype.hasOwnProperty.call(req.body, "description")) {
      project.description = typeof description === "string" ? description.trim() : "";
    }
    await project.save();
    return res.status(200).json({ message: "Project updated successfully", project });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const deleteProject = async (req, res) => {
  try {
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ message: "Project not found" });
    if (!(await isProjectMember(project, req.user._id))) {
      return res.status(403).json({ message: "You are not authorized to delete this project" });
    }
    await Project.findByIdAndDelete(project._id);
    return res.status(200).json({ message: "Project deleted successfully" });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

module.exports = { createProject, getProjects, getProjectById, updateProject, deleteProject };

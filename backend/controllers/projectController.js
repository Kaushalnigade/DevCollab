const mongoose = require("mongoose");
const Project = require("../models/Project");
const Team = require("../models/Team");
const File = require("../models/File");
const Review = require("../models/Review");
const Activity = require("../models/Activity");
const { isTeamMember, isProjectMember } = require("../utils/projectAccess");
const { getProjectTeamIds, normalizeTeamIds, projectHasTeam } = require("../utils/projectTeams");

const validateTeamIds = async (teamIds) => {
    const teams = await Team.find({ _id: { $in: teamIds } });
    const byId = new Map(teams.map((team) => [team._id.toString(), team]));
    if (byId.size !== teamIds.length) return { error: "One or more teams were not found" };
    return { teams: teamIds.map((teamId) => byId.get(teamId)) };
};

const userBelongsToEveryTeam = async (teamIds, userId) => {
    const access = await Promise.all(teamIds.map((teamId) => isTeamMember(teamId, userId)));
    return access.every(Boolean);
};

const populateProject = async (project) => {
    await Promise.all([
        project.populate("team", "name"),
        project.populate("teams", "name"),
        project.populate("createdBy", "name email"),
    ]);
    if (!project.teams?.length && project.team) project.teams = [project.team];
    return project;
};

const populateProjects = async (projects) => Promise.all(projects.map(populateProject));

const createProject = async (req, res) => {
    try {
        const normalized = normalizeTeamIds(req.body.teamIds, req.body.teamId);
        if (normalized.error) return res.status(400).json({ message: normalized.error });

        const { teams, error } = await validateTeamIds(normalized.teamIds);
        if (error) return res.status(404).json({ message: error });
        if (!(await userBelongsToEveryTeam(normalized.teamIds, req.user._id))) {
            return res
                .status(403)
                .json({ message: "You must belong to every team assigned to this project" });
        }

        const { name, description } = req.body;
        if (typeof name !== "string" || !name.trim()) {
            return res.status(400).json({ message: "Project name is required" });
        }

        const project = await Project.create({
            name: name.trim(),
            description: typeof description === "string" ? description.trim() : "",
            team: teams[0]._id,
            teams: teams.map((team) => team._id),
            createdBy: req.user._id,
        });
        await populateProject(project);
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
        const projects = await Project.find({
            $or: [{ teams: { $in: teamIds } }, { team: { $in: teamIds } }],
        }).sort({ updatedAt: -1 });
        await populateProjects(projects);
        return res.status(200).json(projects);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const getProjectsByTeam = async (req, res) => {
    try {
        const { teamId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(teamId)) {
            return res.status(400).json({ message: "Invalid team ID" });
        }
        if (!(await isTeamMember(teamId, req.user._id))) {
            return res.status(403).json({ message: "You are not a member of this team" });
        }
        const projects = await Project.find({
            $or: [{ teams: teamId }, { team: teamId }],
        }).sort({ updatedAt: -1 });
        await populateProjects(projects);
        return res.status(200).json(projects);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const getProjectById = async (req, res) => {
    try {
        const project = await Project.findById(req.params.id);
        if (!project) return res.status(404).json({ message: "Project not found" });
        if (!(await isProjectMember(project, req.user._id))) {
            return res.status(403).json({ message: "You are not authorized to view this project" });
        }
        await populateProject(project);
        return res.status(200).json(project);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const getProjectTeams = async (req, res) => {
    try {
        const project = await Project.findById(req.params.projectId);
        if (!project) return res.status(404).json({ message: "Project not found" });
        if (!(await isProjectMember(project, req.user._id))) {
            return res.status(403).json({ message: "You are not a member of this project" });
        }
        const teams = await Team.find({ _id: { $in: getProjectTeamIds(project) } }).select("name");
        const orderedTeams = getProjectTeamIds(project)
            .map((id) => teams.find((team) => team._id.toString() === id))
            .filter(Boolean);
        return res.status(200).json({ projectId: project._id, teams: orderedTeams });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const updateProjectTeams = async (req, res) => {
    try {
        const normalized = normalizeTeamIds(req.body.teamIds);
        if (normalized.error) return res.status(400).json({ message: normalized.error });
        const project = await Project.findById(req.params.projectId);
        if (!project) return res.status(404).json({ message: "Project not found" });
        if (!(await isProjectMember(project, req.user._id))) {
            return res
                .status(403)
                .json({ message: "You are not authorized to change this project's teams" });
        }
        const validation = await validateTeamIds(normalized.teamIds);
        if (validation.error) return res.status(404).json({ message: validation.error });

        const requestedTeamIds = new Set(normalized.teamIds);
        const removedTeamIds = getProjectTeamIds(project).filter((id) => !requestedTeamIds.has(id));
        if (
            !(await userBelongsToEveryTeam(
                [...normalized.teamIds, ...removedTeamIds],
                req.user._id
            ))
        ) {
            return res
                .status(403)
                .json({ message: "You must belong to every team being assigned or removed" });
        }

        project.teams = validation.teams.map((team) => team._id);
        project.team = project.teams[0];
        await project.save();
        await populateProject(project);
        return res.status(200).json({ message: "Project teams updated successfully", project });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const addProjectTeam = async (req, res) => {
    try {
        const { projectId, teamId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(teamId))
            return res.status(400).json({ message: "Invalid team ID" });
        const project = await Project.findById(projectId);
        if (!project) return res.status(404).json({ message: "Project not found" });
        if (!(await isProjectMember(project, req.user._id))) {
            return res
                .status(403)
                .json({ message: "You are not authorized to change this project's teams" });
        }
        if (projectHasTeam(project, teamId))
            return res
                .status(409)
                .json({ message: "This team is already assigned to the project" });
        const team = await Team.findById(teamId);
        if (!team) return res.status(404).json({ message: "Team not found" });
        if (!(await isTeamMember(teamId, req.user._id))) {
            return res
                .status(403)
                .json({ message: "You must belong to the team before adding it to this project" });
        }

        project.teams = [...getProjectTeamIds(project), team._id];
        if (!project.team) project.team = team._id;
        await project.save();
        await populateProject(project);
        return res.status(200).json({ message: "Team added to project", project });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const removeProjectTeam = async (req, res) => {
    try {
        const { projectId, teamId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(teamId))
            return res.status(400).json({ message: "Invalid team ID" });
        const project = await Project.findById(projectId);
        if (!project) return res.status(404).json({ message: "Project not found" });
        if (!(await isProjectMember(project, req.user._id))) {
            return res
                .status(403)
                .json({ message: "You are not authorized to change this project's teams" });
        }
        const currentTeamIds = getProjectTeamIds(project);
        if (!currentTeamIds.includes(teamId))
            return res.status(404).json({ message: "This team is not assigned to the project" });
        if (!(await isTeamMember(teamId, req.user._id))) {
            return res.status(403).json({
                message: "You must belong to this team before removing it from the project",
            });
        }
        if (currentTeamIds.length === 1) {
            return res.status(400).json({ message: "A project must have at least one team" });
        }

        const nextTeamIds = currentTeamIds.filter((id) => id !== teamId);
        project.teams = nextTeamIds;
        if (project.team?.toString() === teamId) project.team = nextTeamIds[0];
        await project.save();
        await populateProject(project);
        return res.status(200).json({ message: "Team removed from project", project });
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
            return res
                .status(403)
                .json({ message: "You are not authorized to update this project" });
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
        await populateProject(project);
        return res.status(200).json({ message: "Project updated successfully", project });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const deleteProject = async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.isObjectIdOrHexString(id)) {
            return res.status(400).json({ message: "Invalid project ID" });
        }
        const project = await Project.findById(id);
        if (!project) return res.status(404).json({ message: "Project not found" });
        if (
            project.createdBy?.toString() !== req.user._id.toString() ||
            !(await isProjectMember(project, req.user._id))
        ) {
            return res
                .status(403)
                .json({ message: "Only the project owner can delete this project" });
        }
        const related = { project: project._id };
        const dependents = await Promise.all([
            File.exists(related),
            Review.exists(related),
            Activity.exists(related),
        ]);
        if (dependents.some(Boolean)) {
            return res
                .status(409)
                .json({ message: "This project still contains files, reviews, or activity." });
        }
        const deleted = await Project.deleteOne({ _id: project._id, createdBy: req.user._id });
        if (!deleted.deletedCount) {
            return res
                .status(409)
                .json({ message: "The project changed before it could be deleted." });
        }
        return res.status(200).json({ message: "Project deleted successfully" });
    } catch {
        return res.status(500).json({ message: "Could not delete project" });
    }
};

module.exports = {
    createProject,
    getProjects,
    getProjectsByTeam,
    getProjectById,
    getProjectTeams,
    updateProjectTeams,
    addProjectTeam,
    removeProjectTeam,
    updateProject,
    deleteProject,
};

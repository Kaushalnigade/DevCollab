const Activity = require("../models/Activity");
const Team = require("../models/Team");
const Project = require("../models/Project");
const { isTeamMember, isProjectMember } = require("../utils/projectAccess");
const { getProjectTeamIds } = require("../utils/projectTeams");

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
        if (!(await isTeamMember(team._id, req.user._id))) {
            return res.status(403).json({ message: "You are not a member of this team" });
        }
        if (projectId) {
            const project = await Project.findById(projectId);
            if (!project || !getProjectTeamIds(project).includes(team._id.toString())) {
                return res.status(404).json({ message: "Project not found in this team" });
            }
            if (!(await isProjectMember(project, req.user._id))) {
                return res.status(403).json({ message: "You are not a member of this project" });
            }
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

// GET TEAM ACTIVITIES
const getTeamActivities = async (req, res) => {
    try {
        const team = await Team.findById(req.params.teamId);

        if (!team) {
            return res.status(404).json({
                message: "Team not found",
            });
        }
        if (!(await isTeamMember(team._id, req.user._id))) {
            return res.status(403).json({ message: "You are not a member of this team" });
        }

        const activities = await Activity.find({
            team: req.params.teamId,
        })
            .populate("user", "name email")
            .populate("project", "title")
            .sort({ createdAt: -1 });

        res.status(200).json(activities);
    } catch (error) {
        res.status(500).json({
            message: error.message,
        });
    }
};

// GET PROJECT ACTIVITIES
const getProjectActivities = async (req, res) => {
    try {
        const project = await Project.findById(req.params.projectId);
        if (!project) return res.status(404).json({ message: "Project not found" });
        if (!(await isProjectMember(project, req.user._id))) {
            return res.status(403).json({ message: "You are not a member of this project" });
        }

        const activities = await Activity.find({
            project: req.params.projectId,
        })
            .populate("user", "name email")
            .populate("project", "title")
            .sort({ createdAt: -1 });

        res.status(200).json(activities);
    } catch (error) {
        res.status(500).json({
            message: error.message,
        });
    }
};

module.exports = {
    createActivity,
    getTeamActivities,
    getProjectActivities,
};

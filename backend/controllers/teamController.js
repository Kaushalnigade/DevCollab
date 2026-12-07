const mongoose = require("mongoose");
const Team = require("../models/Team");
const User = require("../models/User");
const Project = require("../models/Project");
const Review = require("../models/Review");
const File = require("../models/File");
const Invitation = require("../models/Invitation");
const Notification = require("../models/Notification");
const Activity = require("../models/Activity");

const idEquals = (left, right) => left?.toString() === right?.toString();

const isTeamOwner = (team, userId) => idEquals(team.createdBy, userId);

const isTeamMember = (team, userId) =>
    isTeamOwner(team, userId) ||
    (team.members || []).some((memberId) => idEquals(memberId, userId));

const isValidTeamId = (teamId) => mongoose.Types.ObjectId.isValid(teamId);

const createTeam = async (req, res) => {
    try {
        const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
        if (!name) {
            return res.status(400).json({ message: "Team name is required" });
        }

        const team = await Team.create({
            name,
            createdBy: req.user._id,
            members: [req.user._id],
        });

        res.status(201).json(team);
    } catch (error) {
        res.status(500).json({
            message: error.message,
        });
    }
};

const getTeams = async (req, res) => {
    try {
        const teams = await Team.find({
            $or: [{ createdBy: req.user._id }, { members: req.user._id }],
        })
            .populate("createdBy", "name email")
            .populate("members", "name email");

        res.status(200).json(teams);
    } catch (error) {
        console.error("Get teams error:", error.message);

        res.status(500).json({
            message: "Failed to retrieve teams",
        });
    }
};

const getTeamById = async (req, res) => {
    try {
        if (!isValidTeamId(req.params.id)) {
            return res.status(400).json({ message: "Invalid team ID" });
        }

        const team = await Team.findById(req.params.id);

        if (!team) {
            return res.status(404).json({
                message: "Team not found",
            });
        }

        if (!isTeamMember(team, req.user._id)) {
            return res.status(403).json({
                message: "You are not authorized to access this team",
            });
        }

        await team.populate("createdBy", "name email");
        await team.populate("members", "name email");

        return res.status(200).json(team);
    } catch (error) {
        console.error("Get team by ID error:", error.message);

        return res.status(500).json({
            message: "Failed to retrieve team details",
        });
    }
};

const updateTeam = async (req, res) => {
    try {
        if (!isValidTeamId(req.params.id)) {
            return res.status(400).json({ message: "Invalid team ID" });
        }

        const team = await Team.findById(req.params.id);

        if (!team) {
            return res.status(404).json({
                message: "Team not found",
            });
        }

        if (!isTeamOwner(team, req.user._id)) {
            return res.status(403).json({ message: "Only the team owner can update this team" });
        }

        const body = req.body || {};
        if (
            Object.prototype.hasOwnProperty.call(body, "createdBy") ||
            Object.prototype.hasOwnProperty.call(body, "members")
        ) {
            return res.status(400).json({
                message: "Team ownership and membership cannot be changed through team updates",
            });
        }

        if (body.name !== undefined) {
            if (typeof body.name !== "string" || !body.name.trim()) {
                return res.status(400).json({ message: "Team name cannot be empty" });
            }
            team.name = body.name.trim();
        }

        await team.save();

        res.status(200).json({
            message: "Team Updated",
            team,
        });
    } catch (error) {
        res.status(500).json({
            message: error.message,
        });
    }
};

const deleteTeam = async (req, res) => {
    if (!isValidTeamId(req.params.id)) {
        return res.status(400).json({ message: "Invalid team ID" });
    }

    const session = await mongoose.startSession();
    let outcome = "deleted";
    try {
        await session.withTransaction(async () => {
            outcome = "deleted";
            const team = await Team.findById(req.params.id).session(session);
            if (!team) {
                outcome = "notFound";
                return;
            }

            if (!isTeamOwner(team, req.user._id)) {
                outcome = "forbidden";
                return;
            }

            const dependentProject = await Project.exists({
                $or: [{ team: team._id }, { teams: team._id }],
            }).session(session);
            const dependentReview = await Review.exists({ team: team._id }).session(session);
            const dependentFile = await File.exists({ team: team._id }).session(session);
            if (dependentProject || dependentReview || dependentFile) {
                outcome = "hasProjects";
                return;
            }

            const deleted = await Team.deleteOne(
                { _id: team._id, createdBy: req.user._id },
                { session }
            );
            if (deleted.deletedCount !== 1) {
                throw new Error("Team ownership changed during deletion");
            }

            const invitations = await Invitation.find({ team: team._id })
                .select("_id")
                .session(session);
            if (invitations.length) {
                const invitationIds = invitations
                    .map((invitation) => invitation._id.toString())
                    .join("|");
                await Notification.deleteMany(
                    {
                        link: { $regex: `^/invitations\\?invitationId=(${invitationIds})(?:$|&)` },
                    },
                    { session }
                );
            }

            await Invitation.deleteMany({ team: team._id }, { session });
            await Notification.deleteMany(
                {
                    link: { $regex: `^/teams/${team._id}(?:$|[?#/])` },
                },
                { session }
            );
            await Activity.deleteMany({ team: team._id }, { session });
        });

        if (outcome === "notFound") {
            return res.status(404).json({ message: "Team not found" });
        }
        if (outcome === "forbidden") {
            return res.status(403).json({ message: "Only the team owner can delete this team" });
        }
        if (outcome === "hasProjects") {
            return res.status(409).json({
                message: "This team is still referenced by projects, reviews, or files",
            });
        }

        res.status(200).json({
            message: "Team Deleted Successfully",
        });
    } catch (error) {
        console.error("Delete team error:", error.message);
        res.status(500).json({
            message: "Failed to delete team",
        });
    } finally {
        await session.endSession();
    }
};

const addMember = async (req, res) => {
    try {
        if (!isValidTeamId(req.params.id)) {
            return res.status(400).json({ message: "Invalid team ID" });
        }

        const team = await Team.findById(req.params.id);

        if (!team) {
            return res.status(404).json({
                message: "Team not found",
            });
        }

        if (!isTeamOwner(team, req.user._id)) {
            return res.status(403).json({ message: "Only the team owner can add members" });
        }

        const email =
            typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return res.status(400).json({ message: "Enter a valid member email address" });
        }

        const user = await User.findOne({ email });

        if (!user) {
            return res.status(404).json({
                message: "User not found",
            });
        }

        if (isTeamMember(team, user._id)) {
            return res.status(400).json({
                message: "User already in team",
            });
        }

        const result = await Team.updateOne(
            {
                _id: team._id,
                createdBy: req.user._id,
                members: { $ne: user._id },
            },
            { $addToSet: { members: user._id } }
        );
        if (result.matchedCount !== 1) {
            const currentTeam = await Team.findById(team._id).select("createdBy members");
            if (!currentTeam || !isTeamOwner(currentTeam, req.user._id)) {
                return res.status(403).json({ message: "Only the team owner can add members" });
            }
            return res.status(400).json({ message: "User already in team" });
        }

        team.members.push(user._id);

        res.status(200).json({
            message: "Member Added Successfully",
            team,
        });
    } catch (error) {
        res.status(500).json({
            message: error.message,
        });
    }
};

const removeMember = async (req, res) => {
    try {
        if (!isValidTeamId(req.params.id) || !isValidTeamId(req.params.memberId)) {
            return res.status(400).json({ message: "Invalid team or member ID" });
        }

        const team = await Team.findById(req.params.id);

        if (!team) {
            return res.status(404).json({
                message: "Team not found",
            });
        }

        if (!isTeamOwner(team, req.user._id)) {
            return res.status(403).json({
                message: "Only the team owner can remove members",
            });
        }

        const memberId = req.params.memberId;

        if (idEquals(team.createdBy, memberId)) {
            return res.status(400).json({
                message: "The team owner cannot be removed",
            });
        }

        if (!(team.members || []).some((member) => idEquals(member, memberId))) {
            return res.status(404).json({
                message: "Member not found in team",
            });
        }

        const result = await Team.updateOne(
            {
                _id: team._id,
                createdBy: req.user._id,
                members: memberId,
            },
            { $pull: { members: memberId } }
        );
        if (result.matchedCount !== 1) {
            return res.status(404).json({ message: "Member not found in team" });
        }

        team.members = team.members.filter((member) => !idEquals(member, memberId));

        res.status(200).json({
            message: "Member removed successfully",
            team,
        });
    } catch (error) {
        res.status(500).json({
            message: error.message,
        });
    }
};

module.exports = {
    createTeam,
    getTeams,
    getTeamById,
    updateTeam,
    deleteTeam,
    addMember,
    removeMember,
};

const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const Team = require("../models/Team");
const Project = require("../models/Project");
const Invitation = require("../models/Invitation");
const Notification = require("../models/Notification");
const { getProjectTeamIds } = require("../utils/projectTeams");

class AccountDeletionError extends Error {
  constructor(status, message, details = {}) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const normalizeTransfers = (value, label) => {
  if (value === undefined) return {};
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AccountDeletionError(400, `${label} must be an object mapping resource IDs to new owner IDs`);
  }

  const normalized = {};
  for (const [resourceId, ownerId] of Object.entries(value)) {
    if (!mongoose.Types.ObjectId.isValid(resourceId) || !mongoose.Types.ObjectId.isValid(ownerId)) {
      throw new AccountDeletionError(400, `${label} contains an invalid ID`);
    }
    normalized[new mongoose.Types.ObjectId(resourceId).toString()] = new mongoose.Types.ObjectId(ownerId).toString();
  }
  return normalized;
};

const memberIdsForTeam = (team) => [
  ...(team.createdBy ? [team.createdBy.toString()] : []),
  ...(team.members || []).map((member) => member.toString()),
];

const deleteMyAccount = async (req, res) => {
  const { currentPassword } = req.body || {};
  if (typeof currentPassword !== "string" || !currentPassword) {
    return res.status(400).json({ message: "Enter your current password to confirm account deletion" });
  }

  let teamTransfers;
  let projectTransfers;
  try {
    teamTransfers = normalizeTransfers(req.body?.teamOwnershipTransfers, "teamOwnershipTransfers");
    projectTransfers = normalizeTransfers(req.body?.projectOwnershipTransfers, "projectOwnershipTransfers");
  } catch (error) {
    return res.status(error.status || 400).json({ message: error.message });
  }

  const account = await User.findById(req.user._id).select("password");
  if (!account || !(await bcrypt.compare(currentPassword, account.password))) {
    return res.status(401).json({ message: "Current password is incorrect" });
  }

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const userId = req.user._id.toString();
      const ownedTeams = await Team.find({ createdBy: req.user._id }).session(session);
      const ownedProjects = await Project.find({ createdBy: req.user._id }).session(session);
      const ownedTeamIds = new Set(ownedTeams.map((team) => team._id.toString()));
      const ownedProjectIds = new Set(ownedProjects.map((project) => project._id.toString()));

      const unexpectedTeamTransfers = Object.keys(teamTransfers).filter((id) => !ownedTeamIds.has(id));
      const unexpectedProjectTransfers = Object.keys(projectTransfers).filter((id) => !ownedProjectIds.has(id));
      if (unexpectedTeamTransfers.length || unexpectedProjectTransfers.length) {
        throw new AccountDeletionError(400, "Ownership transfers must refer only to teams or projects you own");
      }

      const required = {
        teams: ownedTeams.filter((team) => !teamTransfers[team._id.toString()]),
        projects: ownedProjects.filter((project) => !projectTransfers[project._id.toString()]),
      };
      if (required.teams.length || required.projects.length) {
        throw new AccountDeletionError(409, "Transfer ownership of your teams and projects before deleting your account", {
          ownershipTransfersRequired: {
            teams: required.teams.map((team) => ({ _id: team._id, name: team.name })),
            projects: required.projects.map((project) => ({ _id: project._id, name: project.name })),
          },
        });
      }

      const requestedOwnerIds = [...new Set([...Object.values(teamTransfers), ...Object.values(projectTransfers)])];
      const activeOwners = new Set((await User.find({ _id: { $in: requestedOwnerIds } }).select("_id").session(session)).map((user) => user._id.toString()));

      for (const team of ownedTeams) {
        const nextOwnerId = teamTransfers[team._id.toString()];
        if (nextOwnerId === userId || !activeOwners.has(nextOwnerId) || !team.members.some((memberId) => memberId.toString() === nextOwnerId)) {
          throw new AccountDeletionError(400, `The replacement owner for team “${team.name}” must be an existing team member`);
        }
      }

      for (const project of ownedProjects) {
        const nextOwnerId = projectTransfers[project._id.toString()];
        if (nextOwnerId === userId || !activeOwners.has(nextOwnerId)) {
          throw new AccountDeletionError(400, `Choose an active replacement owner for project “${project.name}”`);
        }
        const teamIds = getProjectTeamIds(project);
        const teams = await Team.find({ _id: { $in: teamIds } }).select("createdBy members").session(session);
        const belongsToProject = teams.some((team) => memberIdsForTeam(team).includes(nextOwnerId));
        if (!belongsToProject) {
          throw new AccountDeletionError(400, `The replacement owner for project “${project.name}” must belong to one of its teams`);
        }
      }

      for (const team of ownedTeams) {
        await Team.updateOne(
          { _id: team._id, createdBy: req.user._id },
          { $set: { createdBy: teamTransfers[team._id.toString()] } },
          { session }
        );
      }
      for (const project of ownedProjects) {
        await Project.updateOne(
          { _id: project._id, createdBy: req.user._id },
          { $set: { createdBy: projectTransfers[project._id.toString()] } },
          { session }
        );
      }

      await Team.updateMany({ members: req.user._id }, { $pull: { members: req.user._id } }, { session });
      await Invitation.deleteMany({ $or: [{ sender: req.user._id }, { receiver: req.user._id }] }, { session });
      await Notification.deleteMany({ $or: [{ sender: req.user._id }, { recipient: req.user._id }] }, { session });
      await User.deleteOne({ _id: req.user._id }, { session });
    });

    return res.status(200).json({
      message: "Account deleted successfully. Team and project ownership was transferred, and your sessions are no longer valid.",
    });
  } catch (error) {
    if (error instanceof AccountDeletionError) {
      return res.status(error.status).json({ message: error.message, ...error.details });
    }
    if (error.code === 20 || /replica set|transaction numbers are only allowed/i.test(error.message || "")) {
      return res.status(503).json({ message: "Account deletion requires MongoDB transaction support. No account data was changed." });
    }
    console.error("Account deletion failed:", error);
    return res.status(500).json({ message: "Account deletion failed. No account data was changed." });
  } finally {
    await session.endSession();
  }
};

module.exports = { deleteMyAccount };

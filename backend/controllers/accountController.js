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

const memberIdsForTeam = (team) => [
  ...(team.createdBy ? [team.createdBy.toString()] : []),
  ...(team.members || []).map((member) => member.toString()),
];

const deleteMyAccount = async (req, res) => {
  const { currentPassword } = req.body || {};
  if (typeof currentPassword !== "string" || !currentPassword) {
    return res.status(400).json({ message: "Enter your current password to confirm account deletion" });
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
      const projectTeamIds = [...new Set(ownedProjects.flatMap(getProjectTeamIds))];
      const relevantTeams = await Team.find({
        _id: { $in: [...new Set([...ownedTeams.map((team) => team._id.toString()), ...projectTeamIds])] },
      }).session(session);
      const teamsById = new Map(relevantTeams.map((team) => [team._id.toString(), team]));
      const candidateIds = new Set();
      for (const team of relevantTeams) {
        for (const memberId of memberIdsForTeam(team)) {
          const id = memberId.toString();
          if (id !== userId) candidateIds.add(id);
        }
      }
      const activeMembers = new Set((await User.find({ _id: { $in: [...candidateIds] } }).select("_id").session(session)).map((user) => user._id.toString()));

      const teamTransfers = new Map();
      const projectTransfers = new Map();
      const unavailable = { teams: [], projects: [] };

      for (const team of ownedTeams) {
        const replacement = team.members.find((memberId) => {
          const id = memberId.toString();
          return id !== userId && activeMembers.has(id);
        });
        if (replacement) teamTransfers.set(team._id.toString(), replacement);
        else unavailable.teams.push({ _id: team._id, name: team.name });
      }

      for (const project of ownedProjects) {
        const replacement = getProjectTeamIds(project)
          .map((id) => teamsById.get(id))
          .filter(Boolean)
          .flatMap(memberIdsForTeam)
          .find((memberId) => {
            const id = memberId.toString();
            return id !== userId && activeMembers.has(id);
          });
        if (replacement) projectTransfers.set(project._id.toString(), replacement);
        else unavailable.projects.push({ _id: project._id, name: project.name });
      }

      if (unavailable.teams.length || unavailable.projects.length) {
        throw new AccountDeletionError(409, "Account deletion is blocked because some teams or projects have no remaining active member to take ownership", {
          ownershipTransferUnavailable: unavailable,
        });
      }

      for (const team of ownedTeams) {
        await Team.updateOne(
          { _id: team._id, createdBy: req.user._id },
          { $set: { createdBy: teamTransfers.get(team._id.toString()) } },
          { session }
        );
      }
      for (const project of ownedProjects) {
        await Project.updateOne(
          { _id: project._id, createdBy: req.user._id },
          { $set: { createdBy: projectTransfers.get(project._id.toString()) } },
          { session }
        );
      }

      await Team.updateMany({ members: req.user._id }, { $pull: { members: req.user._id } }, { session });
      await Invitation.deleteMany({ $or: [{ sender: req.user._id }, { receiver: req.user._id }] }, { session });
      await Notification.deleteMany({ $or: [{ sender: req.user._id }, { recipient: req.user._id }] }, { session });
      await User.deleteOne({ _id: req.user._id }, { session });
    });

    return res.status(200).json({
      message: "Account deleted successfully. Team and project ownership was automatically transferred to existing members.",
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

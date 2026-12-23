const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const Team = require("../models/Team");
const Project = require("../models/Project");
const Invitation = require("../models/Invitation");
const Notification = require("../models/Notification");
const Review = require("../models/Review");
const Comment = require("../models/Comment");
const AIReviewHistory = require("../models/AIReviewHistory");
const ReviewActivity = require("../models/ReviewActivity");
const File = require("../models/File");
const Activity = require("../models/Activity");
const OtpVerificationSession = require("../models/OtpVerificationSession");
const OtpRegistrationCredential = require("../models/OtpRegistrationCredential");
const { getProjectTeamIds } = require("../utils/projectTeams");
const socketUtils = require("../utils/socket");
const { hasOnly } = require("../utils/authInput");
const { normalizeIp } = require("../services/otpSecurity");
const { createLoginLimiter } = require("../services/loginRateLimit");
const fs = require("fs/promises");
const path = require("path");
const limitDeletionPassword = createLoginLimiter();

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
    if (
        !hasOnly(req.body, ["currentPassword"]) ||
        typeof currentPassword !== "string" ||
        !currentPassword
    ) {
        return res
            .status(400)
            .json({ message: "Enter your current password to confirm account deletion" });
    }

    let session;
    let filesToRemove = [];
    let deletedTeamCount = 0;
    let deletedProjectCount = 0;
    try {
        const ip = normalizeIp(req.ip);
        if (!ip) return res.status(503).json({ message: "Account deletion is unavailable." });
        const ticket = await (req.app.locals.loginLimiter || limitDeletionPassword)({
            ip,
            email: req.user.email,
        });
        if (ticket.retryAfter) {
            return res
                .set("Retry-After", String(ticket.retryAfter))
                .status(429)
                .json({ message: "Too many password attempts. Please try again later." });
        }
        const account = await User.findById(req.user._id).select("email tokenVersion +password");
        if (!account || !(await bcrypt.compare(currentPassword, account.password))) {
            return res.status(401).json({ message: "Current password is incorrect" });
        }
        await ticket.releaseAccount();
        session = await mongoose.startSession();
        await session.withTransaction(async () => {
            filesToRemove = [];
            deletedTeamCount = 0;
            deletedProjectCount = 0;
            // Driver retries must recheck the authorization against their new snapshot.
            const current = await User.findById(req.user._id)
                .select("email tokenVersion +password")
                .session(session);
            if (
                !current ||
                current.password !== account.password ||
                current.email !== account.email ||
                current.tokenVersion !== req.user.tokenVersion
            ) {
                throw new AccountDeletionError(401, "Account security changed. Sign in again.");
            }
            const userId = req.user._id.toString();
            const userTeams = await Team.find({
                $or: [{ createdBy: req.user._id }, { members: req.user._id }],
            }).session(session);
            const userTeamIds = userTeams.map((team) => team._id.toString());
            const affectedProjects = await Project.find({
                $or: [
                    { createdBy: req.user._id },
                    { teams: { $in: userTeamIds } },
                    { team: { $in: userTeamIds } },
                ],
            }).session(session);
            const projectTeamIds = affectedProjects.flatMap(getProjectTeamIds);
            const relevantTeams = await Team.find({
                _id: { $in: [...new Set([...userTeamIds, ...projectTeamIds])] },
            }).session(session);
            const teamsById = new Map(relevantTeams.map((team) => [team._id.toString(), team]));
            const candidateIds = new Set();
            for (const team of relevantTeams) {
                for (const memberId of memberIdsForTeam(team)) {
                    const id = memberId.toString();
                    if (id !== userId) candidateIds.add(id);
                }
            }
            const activeMembers = new Set(
                (
                    await User.find({ _id: { $in: [...candidateIds] } })
                        .select("_id")
                        .session(session)
                ).map((user) => user._id.toString())
            );

            const deletingTeamIds = new Set();
            const teamTransfers = new Map();
            for (const team of userTeams) {
                const replacement = memberIdsForTeam(team).find((memberId) => {
                    const id = memberId.toString();
                    return id !== userId && activeMembers.has(id);
                });
                if (!replacement) deletingTeamIds.add(team._id.toString());
                else if (team.createdBy?.toString() === userId)
                    teamTransfers.set(team._id.toString(), replacement);
            }

            const deletingProjectIds = new Set();
            const projectTransfers = new Map();
            const projectTeamsToKeep = new Map();
            for (const project of affectedProjects) {
                const remainingTeamIds = getProjectTeamIds(project).filter((teamId) => {
                    const team = teamsById.get(teamId);
                    return team && !deletingTeamIds.has(teamId);
                });
                const projectMembers = new Set();
                for (const teamId of remainingTeamIds) {
                    for (const memberId of memberIdsForTeam(teamsById.get(teamId))) {
                        const id = memberId.toString();
                        if (id !== userId && activeMembers.has(id)) projectMembers.add(id);
                    }
                }

                if (!projectMembers.size) {
                    deletingProjectIds.add(project._id.toString());
                    continue;
                }

                projectTeamsToKeep.set(project._id.toString(), remainingTeamIds);
                if (project.createdBy?.toString() === userId) {
                    const replacement = remainingTeamIds
                        .map((teamId) => teamsById.get(teamId))
                        .flatMap(memberIdsForTeam)
                        .find((memberId) => projectMembers.has(memberId.toString()));
                    projectTransfers.set(project._id.toString(), replacement);
                }
            }

            const deletingProjectObjectIds = [...deletingProjectIds].map(
                (id) => new mongoose.Types.ObjectId(id)
            );
            const deletingTeamObjectIds = [...deletingTeamIds].map(
                (id) => new mongoose.Types.ObjectId(id)
            );
            const projectObjectIdsToKeep = [...projectTeamsToKeep.keys()]
                .filter((id) => !deletingProjectIds.has(id))
                .map((id) => new mongoose.Types.ObjectId(id));

            // Transfer leadership for surviving teams before removing the account.
            for (const [teamId, replacementId] of teamTransfers) {
                await Team.updateOne(
                    { _id: teamId, createdBy: req.user._id },
                    { $set: { createdBy: replacementId } },
                    { session }
                );
            }

            // Remove empty teams from surviving projects, preserving shared projects.
            for (const projectId of projectObjectIdsToKeep) {
                const teamIds = projectTeamsToKeep.get(projectId.toString());
                const project = await Project.findById(projectId).session(session);
                if (!project || !teamIds?.length) continue;
                project.teams = teamIds.map((teamId) => new mongoose.Types.ObjectId(teamId));
                project.team = project.teams[0];
                const newOwner = projectTransfers.get(project._id.toString());
                if (newOwner) project.createdBy = newOwner;
                await project.save({ session });
                if (deletingTeamObjectIds.length) {
                    await Review.updateMany(
                        { project: project._id, team: { $in: deletingTeamObjectIds } },
                        { $set: { team: project.team } },
                        { session }
                    );
                    await File.updateMany(
                        { project: project._id, team: { $in: deletingTeamObjectIds } },
                        { $set: { team: project.team } },
                        { session }
                    );
                }
            }

            if (deletingProjectObjectIds.length) {
                const reviews = await Review.find({ project: { $in: deletingProjectObjectIds } })
                    .select("_id")
                    .session(session);
                const reviewIds = reviews.map((review) => review._id);
                const projectFiles = await File.find({ project: { $in: deletingProjectObjectIds } })
                    .select("fileUrl")
                    .session(session);
                filesToRemove = projectFiles.map((file) => file.fileUrl).filter(Boolean);

                if (reviewIds.length) {
                    const reviewIdPattern = reviewIds.map((id) => id.toString()).join("|");
                    await Notification.deleteMany(
                        { link: { $regex: `^/reviews/(${reviewIdPattern})(?:$|[?#/])` } },
                        { session }
                    );
                }
                await Comment.deleteMany({ review: { $in: reviewIds } }, { session });
                await AIReviewHistory.deleteMany(
                    {
                        $or: [
                            { review: { $in: reviewIds } },
                            { file: { $in: projectFiles.map((file) => file._id) } },
                        ],
                    },
                    { session }
                );
                await ReviewActivity.deleteMany({ review: { $in: reviewIds } }, { session });
                await Review.deleteMany({ _id: { $in: reviewIds } }, { session });
                await File.deleteMany({ project: { $in: deletingProjectObjectIds } }, { session });
                await Activity.deleteMany(
                    { project: { $in: deletingProjectObjectIds } },
                    { session }
                );
                await Project.deleteMany({ _id: { $in: deletingProjectObjectIds } }, { session });
                deletedProjectCount = deletingProjectObjectIds.length;
            }

            if (deletingTeamObjectIds.length) {
                const teamInvitations = await Invitation.find({
                    team: { $in: deletingTeamObjectIds },
                })
                    .select("_id")
                    .session(session);
                if (teamInvitations.length) {
                    const invitationIdPattern = teamInvitations
                        .map((invitation) => invitation._id.toString())
                        .join("|");
                    await Notification.deleteMany(
                        {
                            link: {
                                $regex: `^/invitations\\?invitationId=(${invitationIdPattern})(?:$|&)`,
                            },
                        },
                        { session }
                    );
                }
                await Invitation.deleteMany({ team: { $in: deletingTeamObjectIds } }, { session });
                const teamIdPattern = [...deletingTeamIds].join("|");
                await Notification.deleteMany(
                    { link: { $regex: `^/teams/(${teamIdPattern})(?:$|[?#/])` } },
                    { session }
                );
                await Activity.deleteMany({ team: { $in: deletingTeamObjectIds } }, { session });
                await Team.deleteMany({ _id: { $in: deletingTeamObjectIds } }, { session });
                deletedTeamCount = deletingTeamObjectIds.length;
            }

            await Team.updateMany(
                { members: req.user._id },
                { $pull: { members: req.user._id } },
                { session }
            );
            await Invitation.deleteMany(
                { $or: [{ sender: req.user._id }, { receiver: req.user._id }] },
                { session }
            );
            await Notification.deleteMany(
                { $or: [{ sender: req.user._id }, { recipient: req.user._id }] },
                { session }
            );
            // Remove account-bound challenges and any credentials for this email.
            await OtpVerificationSession.deleteMany(
                { $or: [{ userId: req.user._id }, { email: current.email }] },
                { session }
            );
            await OtpRegistrationCredential.deleteMany({ email: current.email }, { session });
            await User.deleteOne({ _id: req.user._id }, { session });
        });

        // The transaction has committed, so this account cannot be restored by an abort.
        socketUtils.disconnectUserSockets(req.user._id);

        const uploadsDirectory = path.resolve(__dirname, "../uploads");
        const uploadsPrefix = `${uploadsDirectory}${path.sep}`.toLowerCase();
        const fileCleanupFailures = [];
        for (const fileUrl of new Set(filesToRemove)) {
            const absolutePath = path.resolve(fileUrl);
            if (!absolutePath.toLowerCase().startsWith(uploadsPrefix)) continue;
            try {
                await fs.unlink(absolutePath);
            } catch (error) {
                if (error.code !== "ENOENT") fileCleanupFailures.push(path.basename(absolutePath));
            }
        }

        return res.status(200).json({
            message:
                "Account deleted successfully. Ownership was transferred where members remain, and empty teams or projects were deleted.",
            deletedTeams: deletedTeamCount,
            deletedProjects: deletedProjectCount,
            ...(fileCleanupFailures.length
                ? { fileCleanupWarning: "Some stored files could not be removed from disk." }
                : {}),
        });
    } catch (error) {
        if (error instanceof AccountDeletionError) {
            return res.status(error.status).json({ message: error.message, ...error.details });
        }
        if (
            error.code === 20 ||
            /replica set|transaction numbers are only allowed/i.test(error.message || "")
        ) {
            return res.status(503).json({
                message:
                    "Account deletion requires MongoDB transaction support. No account data was changed.",
            });
        }
        console.error("Account deletion failed.");
        return res
            .status(500)
            .json({ message: "Account deletion failed. No account data was changed." });
    } finally {
        if (session) await session.endSession();
    }
};

module.exports = { deleteMyAccount };

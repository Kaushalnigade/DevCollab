const Notification = require("../models/Notification");
const Project = require("../models/Project");
const Team = require("../models/Team");
const { getIO } = require("./socket");
const { userRoom } = require("./socketRooms");
const { getProjectTeamIds } = require("./projectTeams");

const notifyUser = async ({ recipient, sender, type, message, link = "" }) => {
    const notification = await Notification.create({ recipient, sender, type, message, link });
    await notification.populate("sender", "name email");
    getIO().to(userRoom(recipient)).emit("newNotification", notification);
    return notification;
};

const notifyProjectMembers = async ({
    projectId,
    sender,
    type,
    message,
    link = "",
    includeSender = false,
}) => {
    const project = await Project.findById(projectId).select("team teams");
    if (!project) return [];
    const teamIds = getProjectTeamIds(project);
    const teams = await Team.find({ _id: { $in: teamIds } }).select("createdBy members");
    const senderId = sender.toString();
    const recipients = new Set();
    for (const team of teams) {
        if (team.createdBy) recipients.add(team.createdBy.toString());
        for (const member of team.members) recipients.add(member.toString());
    }
    if (!includeSender) recipients.delete(senderId);
    return Promise.all(
        [...recipients].map((recipient) => notifyUser({ recipient, sender, type, message, link }))
    );
};

module.exports = { notifyUser, notifyProjectMembers };

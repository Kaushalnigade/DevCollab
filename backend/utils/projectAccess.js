const Team = require("../models/Team");
const Project = require("../models/Project");
const { getProjectTeamIds } = require("./projectTeams");

const isTeamMember = async (teamId, userId) => {
    const team = await Team.findById(teamId).select("createdBy members");
    if (!team || !userId) return false;

    const targetUserId = userId.toString();
    return (
        team.createdBy?.toString() === targetUserId ||
        team.members.some((memberId) => memberId.toString() === targetUserId)
    );
};

const isProjectMember = async (projectOrId, userId) => {
    let project = projectOrId;
    if (!project?.team && !project?.teams) {
        project = await Project.findById(projectOrId).select("team teams");
    }
    if (!project) return false;

    const teamIds = getProjectTeamIds(project);
    const memberships = await Promise.all(teamIds.map((teamId) => isTeamMember(teamId, userId)));
    return memberships.some(Boolean);
};

module.exports = { isTeamMember, isProjectMember };

const Team = require("../models/Team");

const isTeamMember = async (teamId, userId) => Boolean(await Team.exists({
  _id: teamId,
  $or: [{ createdBy: userId }, { members: userId }],
}));

const isProjectMember = async (projectOrTeamId, userId) => {
  const teamId = projectOrTeamId?.team?._id || projectOrTeamId?.team || projectOrTeamId?._id || projectOrTeamId;
  if (!teamId) return false;
  return isTeamMember(teamId, userId);
};

module.exports = { isTeamMember, isProjectMember };

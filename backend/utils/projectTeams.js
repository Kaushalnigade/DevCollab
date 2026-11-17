const mongoose = require("mongoose");

const normalizeTeamIds = (teamIds, legacyTeamId) => {
  const values = teamIds === undefined
    ? (legacyTeamId ? [legacyTeamId] : [])
    : teamIds;

  if (!Array.isArray(values) || values.length === 0) {
    return { error: "At least one team must be assigned to the project" };
  }

  const normalized = [];
  const seen = new Set();
  for (const value of values) {
    const id = value?._id ? value._id.toString() : value?.toString?.().trim();
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return { error: "One or more team IDs are invalid" };
    }
    const canonicalId = new mongoose.Types.ObjectId(id).toString();
    if (seen.has(canonicalId)) {
      return { error: "A team cannot be assigned to a project more than once" };
    }
    seen.add(canonicalId);
    normalized.push(canonicalId);
  }

  return { teamIds: normalized };
};

const getProjectTeamIds = (project) => {
  if (!project) return [];
  const values = [
    ...(Array.isArray(project.teams) ? project.teams : []),
    ...(project.team ? [project.team] : []),
  ];
  const unique = new Map();
  for (const value of values) {
    const id = value?._id ? value._id.toString() : value?.toString?.();
    if (id) unique.set(id, id);
  }
  return [...unique.values()];
};

const projectHasTeam = (project, teamId) =>
  getProjectTeamIds(project).includes(teamId?.toString());

module.exports = { normalizeTeamIds, getProjectTeamIds, projectHasTeam };

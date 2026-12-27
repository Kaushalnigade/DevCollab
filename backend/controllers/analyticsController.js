const { Types } = require("mongoose");
const Team = require("../models/Team");
const Project = require("../models/Project");
const Review = require("../models/Review");
const ReviewActivity = require("../models/ReviewActivity");
const User = require("../models/User");
const { getProjectTeamIds } = require("../utils/projectTeams");

const {
    DAY,
    outcomePipeline,
    findingsPipeline,
    formatOutcomes,
    formatFindings,
} = require("../services/analyticsMetrics");
const dateKey = (date) => date.toISOString().slice(0, 10);

const parseDate = (value) => {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const date = new Date(value + "T00:00:00Z");
    return !Number.isNaN(date.getTime()) && dateKey(date) === value ? date : null;
};

const parseFilters = ({ projectId, teamId, from, to }) => {
    const isId = (value) => typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
    if ([projectId, teamId].some((value) => value !== undefined && !isId(value))) {
        return { error: "Select a valid project and team." };
    }

    const today = Date.now();
    const end = parseDate(to === undefined ? dateKey(new Date(today)) : to);
    const start = parseDate(
        from === undefined && end ? dateKey(new Date(end.getTime() - 27 * DAY)) : from
    );
    if (!start || !end || start > end || end.getTime() - start.getTime() >= 366 * DAY) {
        return { error: "Select a valid date range of up to 366 days." };
    }

    return {
        projectId: projectId?.toLowerCase(),
        teamId: teamId?.toLowerCase(),
        from: dateKey(start),
        to: dateKey(end),
        createdAt: { $gte: start, $lt: new Date(end.getTime() + DAY) },
    };
};

const getScope = async (userId, filters) => {
    const teams = await Team.find({ $or: [{ createdBy: userId }, { members: userId }] })
        .select("name")
        .sort({ name: 1, _id: 1 })
        .lean();
    const teamIds = teams.map(({ _id }) => _id);
    const accessibleTeams = new Set(teamIds.map(String));
    if (filters.teamId && !accessibleTeams.has(filters.teamId)) return null;

    const projects = await Project.find({
        $or: [{ teams: { $in: teamIds } }, { team: { $in: teamIds } }],
    })
        .select("name team teams")
        .sort({ name: 1, _id: 1 })
        .lean();
    if (filters.projectId && !projects.some(({ _id }) => String(_id) === filters.projectId))
        return null;

    const options = projects.map((project) => ({
        _id: project._id,
        name: project.name,
        teamIds: getProjectTeamIds(project).filter((id) => accessibleTeams.has(id)),
    }));

    const selectedProjects = options.filter(
        (project) =>
            (!filters.projectId || String(project._id) === filters.projectId) &&
            (!filters.teamId || project.teamIds.includes(filters.teamId))
    );
    const scopedProjects = new Map(
        selectedProjects.map((project) => [String(project._id), project])
    );
    const scopedTeamIds = new Set();
    const reviewScope = [];
    const legacyTeams = [];

    // Teamless legacy reviews belong to the project's primary team.
    for (const project of projects) {
        const scoped = scopedProjects.get(String(project._id));
        if (!scoped) continue;
        const allowed = filters.teamId ? [filters.teamId] : scoped.teamIds;
        allowed.forEach((id) => scopedTeamIds.add(id));
        const attributedTeams = allowed.map((id) => new Types.ObjectId(id));
        const primaryTeam = String(project.team ?? project.teams?.[0]);
        if (allowed.includes(primaryTeam)) {
            attributedTeams.push(null);
            legacyTeams.push({ project: project._id, team: new Types.ObjectId(primaryTeam) });
        }
        reviewScope.push({ project: project._id, team: { $in: attributedTeams } });
    }

    return {
        options: { projects: options, teams },
        totals: {
            projects: selectedProjects.length,
            teams: filters.projectId ? scopedTeamIds.size : filters.teamId ? 1 : teams.length,
        },
        reviewScope,
        legacyTeams,
    };
};

const contributorPipeline = (scope, createdAt) => [
    { $match: { $or: scope } },
    { $project: { _id: 1 } },
    {
        $lookup: {
            from: ReviewActivity.collection.name,
            localField: "_id",
            foreignField: "review",
            pipeline: [{ $match: { createdAt } }, { $project: { performedBy: 1 } }],
            as: "event",
        },
    },
    { $unwind: "$event" },
    { $group: { _id: "$event.performedBy", count: { $sum: 1 } } },
    { $match: { _id: { $ne: null } } },
    { $sort: { count: -1, _id: 1 } },
    { $limit: 10 },
];

const getAnalytics = async (req, res) => {
    const filters = parseFilters(req.query);
    if (filters.error) return res.status(400).json({ message: filters.error });
    const scope = await getScope(req.user._id, filters);
    if (!scope) return res.status(404).json({ message: "Analytics filter not found." });

    const { reviewScope, totals } = scope;
    const range = filters.createdAt;
    const trendUnit = range.$lt - range.$gte <= 28 * DAY ? "day" : "week";
    const aggregate = (pipeline) => Review.aggregate(pipeline).option({ maxTimeMS: 10000 });
    const [outcomes, findings, contributors] = reviewScope.length
        ? await Promise.all([
              aggregate(outcomePipeline(reviewScope, range)),
              aggregate(findingsPipeline(reviewScope, range, trendUnit, scope.legacyTeams)),
              aggregate(contributorPipeline(reviewScope, range)),
          ])
        : [[], [], []];
    const users = contributors.length
        ? await User.find({ _id: { $in: contributors.map(({ _id }) => _id) } })
              .select("name")
              .lean()
        : [];
    const names = new Map(users.map(({ _id, name }) => [String(_id), name]));

    return res.json({
        filters: { from: filters.from, to: filters.to, ...scope.options },
        totals,
        outcomes: formatOutcomes(outcomes[0]),
        findings: formatFindings(findings[0], trendUnit),
        contributors: contributors.map(({ _id, count }) => ({
            id: _id,
            name: names.get(String(_id)) ?? "Deleted user",
            count,
        })),
    });
};

module.exports = { getAnalytics };

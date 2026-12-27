const { Types } = require("mongoose");
const Team = require("../models/Team");
const Project = require("../models/Project");
const Review = require("../models/Review");
const ReviewActivity = require("../models/ReviewActivity");
const AIReviewHistory = require("../models/AIReviewHistory");
const User = require("../models/User");
const { getProjectTeamIds } = require("../utils/projectTeams");

const DAY = 86_400_000;
const dateKey = (date) => date.toISOString().slice(0, 10);
const reviewStatuses = Review.schema.path("status").enumValues;
const issueCategories = AIReviewHistory.schema
    .path("aiReview.issues")
    .schema.path("category").enumValues;
const issueSeverities = AIReviewHistory.schema
    .path("aiReview.issues")
    .schema.path("severity").enumValues;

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
        from === undefined && end ? dateKey(new Date(end.getTime() - 29 * DAY)) : from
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

    // Teamless legacy reviews belong to the project's primary team.
    for (const project of projects) {
        const scoped = scopedProjects.get(String(project._id));
        if (!scoped) continue;
        const allowed = filters.teamId ? [filters.teamId] : scoped.teamIds;
        allowed.forEach((id) => scopedTeamIds.add(id));
        const attributedTeams = allowed.map((id) => new Types.ObjectId(id));
        const primaryTeam = String(project.team ?? project.teams?.[0]);
        if (allowed.includes(primaryTeam)) attributedTeams.push(null);
        reviewScope.push({ project: project._id, team: { $in: attributedTeams } });
    }

    return {
        options: { projects: options, teams },
        totals: {
            projects: selectedProjects.length,
            teams: filters.projectId ? scopedTeamIds.size : filters.teamId ? 1 : teams.length,
        },
        reviewScope,
    };
};

// Start from visible reviews and look up only their events in the selected period.
const scopedEvents = (scope, from, createdAt, fields) => [
    { $match: { $or: scope } },
    { $project: { _id: 1 } },
    {
        $lookup: {
            from,
            localField: "_id",
            foreignField: "review",
            pipeline: [{ $match: { createdAt } }, { $project: fields }],
            as: "event",
        },
    },
    { $unwind: "$event" },
    { $replaceWith: "$event" },
];

const summarizeCounts = (rows, labels, getLabel = (value) => value) => {
    const counts = new Map(labels.map((label) => [label, 0]));
    for (const { _id, count } of rows) {
        const key = getLabel(_id);
        const label = counts.has(key) ? key : "Other";
        counts.set(label, (counts.get(label) ?? 0) + count);
    }
    return Array.from(counts, ([label, count]) => ({ label, count }));
};

const getAnalytics = async (req, res) => {
    const filters = parseFilters(req.query);
    if (filters.error) return res.status(400).json({ message: filters.error });
    const scope = await getScope(req.user._id, filters);
    if (!scope) return res.status(404).json({ message: "Analytics filter not found." });

    let statuses = [];
    let activity = [];
    let contributors = [];
    let findings = [];
    if (scope.reviewScope.length) {
        const results = await Promise.all([
            Review.aggregate([
                { $match: { $or: scope.reviewScope, createdAt: filters.createdAt } },
                { $group: { _id: "$status", count: { $sum: 1 } } },
            ]).option({ maxTimeMS: 10000 }),
            Review.aggregate([
                ...scopedEvents(
                    scope.reviewScope,
                    ReviewActivity.collection.name,
                    filters.createdAt,
                    {
                        createdAt: 1,
                        performedBy: 1,
                    }
                ),
                {
                    $facet: {
                        activity: [
                            {
                                $group: {
                                    _id: {
                                        $dateToString: { format: "%Y-%m-%d", date: "$createdAt" },
                                    },
                                    count: { $sum: 1 },
                                },
                            },
                            { $sort: { _id: 1 } },
                        ],
                        contributors: [
                            { $group: { _id: "$performedBy", count: { $sum: 1 } } },
                            { $match: { _id: { $ne: null } } },
                            { $sort: { count: -1, _id: 1 } },
                            { $limit: 10 },
                        ],
                    },
                },
            ]).option({ maxTimeMS: 10000 }),
            Review.aggregate([
                ...scopedEvents(
                    scope.reviewScope,
                    AIReviewHistory.collection.name,
                    filters.createdAt,
                    {
                        "aiReview.issues.category": 1,
                        "aiReview.issues.severity": 1,
                    }
                ),
                { $unwind: "$aiReview.issues" },
                {
                    $group: {
                        _id: {
                            category: "$aiReview.issues.category",
                            severity: "$aiReview.issues.severity",
                        },
                        count: { $sum: 1 },
                    },
                },
            ]).option({ maxTimeMS: 10000 }),
        ]);
        [statuses, [{ activity, contributors }], findings] = results;
    }

    const distribution = summarizeCounts(statuses, reviewStatuses);
    const reviewCount = distribution.reduce((total, { count }) => total + count, 0);
    const approved = distribution.find(({ label }) => label === "Approved").count;
    const users = contributors.length
        ? await User.find({ _id: { $in: contributors.map(({ _id }) => _id) } })
              .select("name")
              .lean()
        : [];
    const names = new Map(users.map(({ _id, name }) => [String(_id), name]));

    return res.json({
        filters: { from: filters.from, to: filters.to, ...scope.options },
        totals: { ...scope.totals, reviews: reviewCount },
        statuses: distribution,
        approvalRate: reviewCount ? Math.round((approved / reviewCount) * 1000) / 10 : null,
        activity: activity.map(({ _id, count }) => ({ date: _id, count })),
        findings: {
            categories: summarizeCounts(findings, issueCategories, (issue) => issue.category),
            severities: summarizeCounts(findings, issueSeverities, (issue) => issue.severity),
        },
        contributors: contributors.map(({ _id, count }) => ({
            id: _id,
            name: names.get(String(_id)) ?? "Deleted user",
            count,
        })),
    });
};

module.exports = { getAnalytics };

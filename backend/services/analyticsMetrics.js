const AIReviewHistory = require("../models/AIReviewHistory");
const ReviewActivity = require("../models/ReviewActivity");

const DAY = 86_400_000;
const approved = "Approved";
const changesRequested = "Changes Requested";
const completedStatuses = [approved, changesRequested];
const severityWeights = { Critical: 12, High: 7, Medium: 3, Low: 1, Info: 0, Other: 0 };
const categories = {
    Security: "Security",
    Performance: "Performance",
    "Code Quality": "Code Quality",
    "Best Practice": "Best Practices",
    Bug: "Bugs",
    Other: "Other",
};

const round = (value) => Math.round(value * 10) / 10;

function qualityScore({ lines, penalty }) {
    return lines > 0 ? round(Math.max(0, 100 - (penalty * 100) / Math.max(lines, 100))) : null;
}

function dateBucket(date, unit) {
    return {
        $dateToString: {
            format: "%Y-%m-%d",
            date: {
                $dateTrunc: {
                    date,
                    unit,
                    timezone: "UTC",
                    ...(unit === "week" && { startOfWeek: "monday" }),
                },
            },
        },
    };
}

const increment = (field, value) => ({ $sum: { $cond: [{ $eq: [field, value] }, 1, 0] } });

function outcomePipeline(scope, dateRange) {
    return [
        { $match: { $or: scope, createdAt: { $lt: dateRange.$lt } } },
        {
            $lookup: {
                from: ReviewActivity.collection.name,
                localField: "_id",
                foreignField: "review",
                pipeline: [
                    {
                        $match: {
                            action: "Status Changed",
                            newStatus: { $in: ["Open", ...completedStatuses] },
                            createdAt: { $lt: dateRange.$lt },
                            $expr: { $ne: [{ $ifNull: ["$oldStatus", null] }, "$newStatus"] },
                        },
                    },
                    { $sort: { createdAt: -1, _id: -1 } },
                    { $limit: 1 },
                    { $project: { newStatus: 1, createdAt: 1 } },
                ],
                as: "outcome",
            },
        },
        { $set: { outcome: { $first: "$outcome" } } },
        {
            $set: {
                statusAtEnd: {
                    $ifNull: [
                        "$outcome.newStatus",
                        { $cond: [{ $eq: ["$status", "Open"] }, "Open", null] },
                    ],
                },
            },
        },
        {
            $facet: {
                weeks: [
                    {
                        $match: {
                            statusAtEnd: { $in: completedStatuses },
                            "outcome.createdAt": dateRange,
                        },
                    },
                    {
                        $group: {
                            _id: dateBucket("$outcome.createdAt", "week"),
                            approved: increment("$statusAtEnd", approved),
                            changesRequested: increment("$statusAtEnd", changesRequested),
                        },
                    },
                    { $sort: { _id: 1 } },
                ],
                open: [
                    {
                        $match: {
                            statusAtEnd: "Open",
                            $or: [{ createdAt: dateRange }, { "outcome.createdAt": dateRange }],
                        },
                    },
                    { $count: "count" },
                ],
            },
        },
    ];
}

function latestSamples(groupByBucket) {
    const partition = groupByBucket ? { bucket: "$bucket" } : {};
    const latest = (id) => [
        {
            $group: {
                _id: id,
                sample: {
                    $top: { sortBy: { "run.createdAt": -1, "run._id": -1 }, output: "$$ROOT" },
                },
            },
        },
        { $replaceWith: "$sample" },
    ];
    return [
        ...latest({ ...partition, project: "$project", team: "$team", file: "$run.file" }),
        ...latest({
            ...partition,
            project: "$project",
            team: "$team",
            version: {
                $cond: [
                    {
                        $and: [
                            { $ifNull: ["$run.source.contentHash", false] },
                            { $ifNull: ["$run.source.name", false] },
                        ],
                    },
                    { name: "$run.source.name", hash: "$run.source.contentHash" },
                    { file: "$run.file" },
                ],
            },
        }),
    ];
}

function normalizeLabel(path, labels) {
    return { $cond: [{ $in: [path, labels] }, path, "Other"] };
}

function findingsPipeline(scope, range, unit, legacyTeams) {
    const primaryTeam = legacyTeams.length
        ? {
              $switch: {
                  branches: legacyTeams.map(({ project, team }) => ({
                      case: { $eq: ["$project", project] },
                      then: team,
                  })),
                  default: null,
              },
          }
        : null;
    const severities = Object.keys(severityWeights);
    const categoryKeys = Object.keys(categories);
    const deduplicatedIssues = {
        $setUnion: [
            [],
            {
                $map: {
                    input: { $ifNull: ["$run.aiReview.issues", []] },
                    as: "issue",
                    in: {
                        severity: normalizeLabel("$$issue.severity", severities),
                        category: normalizeLabel("$$issue.category", categoryKeys),
                        line: { $ifNull: ["$$issue.lineNumber", null] },
                        title: {
                            $toLower: { $trim: { input: { $ifNull: ["$$issue.issue", ""] } } },
                        },
                    },
                },
            },
        ],
    };
    const measuredTotals = {
        findings: { $sum: { $size: "$issues" } },
        samples: { $sum: 1 },
        scoredSamples: { $sum: { $cond: [{ $gt: ["$lines", 0] }, 1, 0] } },
        lines: { $sum: "$lines" },
        penalty: { $sum: { $cond: [{ $gt: ["$lines", 0] }, "$penalty", 0] } },
    };
    const countsBy = (field, labels) =>
        Object.fromEntries(
            labels.map((label, index) => [
                field + index,
                {
                    $sum: {
                        $size: {
                            $filter: {
                                input: "$issues",
                                as: "issue",
                                cond: { $eq: ["$$issue." + field, label] },
                            },
                        },
                    },
                },
            ])
        );

    return [
        { $match: { $or: scope } },
        {
            $lookup: {
                from: AIReviewHistory.collection.name,
                localField: "_id",
                foreignField: "review",
                pipeline: [
                    { $match: { createdAt: range, file: { $type: "objectId" } } },
                    {
                        $project: {
                            file: 1,
                            createdAt: 1,
                            source: 1,
                            "aiReview.issues.category": 1,
                            "aiReview.issues.severity": 1,
                            "aiReview.issues.lineNumber": 1,
                            "aiReview.issues.issue": 1,
                        },
                    },
                ],
                as: "run",
            },
        },
        { $unwind: "$run" },
        {
            $project: {
                project: 1,
                team: { $ifNull: ["$team", primaryTeam] },
                "run._id": 1,
                "run.file": 1,
                "run.createdAt": 1,
                "run.source": 1,
                bucket: dateBucket("$run.createdAt", unit),
                issues: deduplicatedIssues,
                lines: {
                    $cond: [
                        {
                            $and: [
                                { $isNumber: "$run.source.lineCount" },
                                { $gt: ["$run.source.lineCount", 0] },
                            ],
                        },
                        "$run.source.lineCount",
                        0,
                    ],
                },
            },
        },
        {
            $set: {
                penalty: {
                    $sum: {
                        $map: {
                            input: "$issues",
                            as: "issue",
                            in: {
                                $switch: {
                                    branches: severities.map((severity) => ({
                                        case: { $eq: ["$$issue.severity", severity] },
                                        then: severityWeights[severity],
                                    })),
                                    default: 0,
                                },
                            },
                        },
                    },
                },
            },
        },
        {
            $facet: {
                summary: [
                    ...latestSamples(false),
                    {
                        $group: {
                            _id: null,
                            ...measuredTotals,
                            ...countsBy("severity", severities),
                            ...countsBy("category", categoryKeys),
                        },
                    },
                ],
                trend: [
                    ...latestSamples(true),
                    { $group: { _id: "$bucket", ...measuredTotals } },
                    { $sort: { _id: 1 } },
                ],
            },
        },
    ];
}

function formatOutcomes({ weeks = [], open = [] } = {}) {
    const totalApproved = weeks.reduce((sum, week) => sum + week.approved, 0);
    const totalChanges = weeks.reduce((sum, week) => sum + week.changesRequested, 0);
    const completed = totalApproved + totalChanges;
    return {
        completed,
        approved: totalApproved,
        changesRequested: totalChanges,
        open: open[0]?.count ?? 0,
        approvalRate: completed ? round((totalApproved * 100) / completed) : null,
        weeks: weeks.map(({ _id, ...counts }) => ({ date: _id, ...counts })),
    };
}

function formatFindings({ summary = [], trend = [] } = {}, unit) {
    const total = summary[0] ?? {};
    const rows = (field, labels) =>
        labels.map((label, index) => ({
            label: field === "category" ? categories[label] : label,
            count: total[field + index] ?? 0,
        }));
    return {
        count: total.findings ?? 0,
        categories: rows("category", Object.keys(categories)),
        severities: rows("severity", Object.keys(severityWeights)),
        score: qualityScore(total),
        analyzedSamples: total.samples ?? 0,
        scoredSamples: total.scoredSamples ?? 0,
        unit,
        trend: trend.map((point) => ({
            date: point._id,
            findings: point.findings,
            score: qualityScore(point),
        })),
    };
}

module.exports = {
    DAY,
    qualityScore,
    outcomePipeline,
    findingsPipeline,
    formatOutcomes,
    formatFindings,
};

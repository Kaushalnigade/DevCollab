const assert = require("node:assert/strict");
const test = require("node:test");
const { Types } = require("mongoose");
const request = require("supertest");

const Team = require("../models/Team");
const Project = require("../models/Project");
const Review = require("../models/Review");
const ReviewActivity = require("../models/ReviewActivity");
const AIReviewHistory = require("../models/AIReviewHistory");
const { qualityScore } = require("../services/analyticsMetrics");
const { createTestContext } = require("./support/testContext");
const { expectStatus, registerAndLogin, withAuth } = require("./support/fixtures");

const endpoint = "/api/analytics";
const period = { from: "2026-05-10", to: "2026-05-11" };
const issue = (category, severity, title = "Synthetic finding") => ({
    category,
    severity,
    issue: title,
});
const count = (rows, label) => rows.find((row) => row.label === label)?.count;

test("Analytics with the isolated MongoDB replica set", { timeout: 240000 }, async (t) => {
    const context = await createTestContext();
    t.after(() => context.close());
    await context.connectDatabase();

    const register = (name) =>
        registerAndLogin(context.app, { name, email: name.toLowerCase() + "@example.test" });
    const [alice, bob, outsider] = await Promise.all([
        register("Alice"),
        register("Bob"),
        register("Outsider"),
    ]);
    const aliceId = alice.user._id;
    const bobId = bob.user._id;

    const [frontend, backend, spare] = await Team.create([
        { name: "Frontend", createdBy: bobId, members: [aliceId] },
        { name: "Backend", createdBy: bobId },
        { name: "Spare", createdBy: aliceId },
    ]);
    const [shared, privateProject] = await Project.create([
        {
            name: "Shared project",
            team: frontend._id,
            teams: [frontend._id, backend._id],
            createdBy: aliceId,
        },
        { name: "Private project", team: backend._id, createdBy: aliceId },
    ]);
    const saveReview = (fields) =>
        Review.create({
            title: "Synthetic review",
            description: "Analytics fixture",
            project: shared._id,
            createdBy: aliceId,
            team: frontend._id,
            createdAt: new Date("2026-05-10T00:00:00.000Z"),
            ...fields,
        });
    const [approved, legacy, old, privateTeamReview, privateReview, changed, reopened] =
        await Promise.all([
            saveReview({ status: "Approved" }),
            saveReview({ status: "Open", team: undefined }),
            saveReview({ status: "Approved", createdAt: new Date("2026-05-09T23:59:59.999Z") }),
            saveReview({ status: "Approved", team: backend._id, createdBy: bobId }),
            saveReview({
                status: "Approved",
                team: backend._id,
                project: privateProject._id,
                createdBy: bobId,
            }),
            saveReview({ status: "Open", createdAt: new Date("2026-05-11T23:59:59.999Z") }),
            saveReview({ status: "Open" }),
            saveReview({ status: "Approved" }), // Legacy status without a dated transition.
        ]);

    const transition = (review, at, oldStatus, newStatus, performedBy = aliceId) =>
        ReviewActivity.create({
            review: review._id,
            performedBy,
            createdAt: new Date(at),
            action: "Status Changed",
            oldStatus,
            newStatus,
        });
    const addHistory = (review, reviewedBy, at, issues, options = {}) =>
        AIReviewHistory.create({
            review: review._id,
            file: new Types.ObjectId(),
            reviewedBy,
            createdAt: new Date(at),
            aiReview: { issues },
            ...options,
        });
    const addActivity = (review, performedBy, at) =>
        ReviewActivity.create({
            review,
            performedBy,
            createdAt: new Date(at),
            action: "Comment Added",
        });
    const firstDay = "2026-05-10T01:00:00Z";
    const lastDay = "2026-05-11T23:59:59.999Z";
    const after = "2026-05-12T00:00:00Z";
    const orphan = new Types.ObjectId();
    const legacyFile = new Types.ObjectId();
    const sameSource = { name: "same.js", contentHash: "a".repeat(64), lineCount: 100 };
    const cleanSource = { name: "clean.js", contentHash: "b".repeat(64), lineCount: 100 };
    await Promise.all([
        transition(approved, firstDay, "Open", "Approved"),
        transition(approved, lastDay, "Approved", "Approved"),
        transition(old, firstDay, "Open", "Changes Requested"),
        transition(old, lastDay, "Changes Requested", "Approved"),
        transition(changed, lastDay, "Open", "Changes Requested"),
        transition(changed, after, "Changes Requested", "Open"),
        transition(reopened, firstDay, "Open", "Approved"),
        transition(reopened, lastDay, "Approved", "Open"),
        transition(privateTeamReview, firstDay, "Open", "Approved", bobId),
        transition(privateReview, firstDay, "Open", "Approved", bobId),
        addActivity(legacy._id, aliceId, firstDay),
        addActivity(orphan, bobId, firstDay),
        addHistory(
            legacy,
            aliceId,
            firstDay,
            [
                issue("Bug", "High", "Duplicate"),
                issue("Bug", "High", "duplicate"),
                issue("Security", "Critical"),
            ],
            { source: sameSource }
        ),
        addHistory(
            changed,
            aliceId,
            lastDay,
            [issue("Code Quality", "Medium"), issue("Performance", "Low")],
            { source: sameSource }
        ),
        addHistory(legacy, aliceId, lastDay, [], { source: cleanSource }),
        addHistory(old, aliceId, firstDay, [issue("Bug", "Critical")], { file: legacyFile }),
        addHistory(old, aliceId, lastDay, [issue("Bug", "Low")], { file: legacyFile }),
        addHistory(old, aliceId, after, [issue("Security", "Critical")], { file: legacyFile }),
        addHistory(privateTeamReview, bobId, firstDay, [issue("Best Practice", "Info")]),
        addHistory(privateReview, bobId, firstDay, [issue("Performance", "High")]),
        addHistory({ _id: orphan }, bobId, firstDay, [issue("Security", "Low")]),
    ]);

    const query = (user, filters = {}) =>
        withAuth(context.app, user.token)
            .get(endpoint)
            .query({ ...period, ...filters });

    await t.test("requires authentication and marks responses private", async () => {
        const response = await request(context.app).get(endpoint);
        expectStatus(response, 401, "anonymous analytics");
        assert.equal(response.headers["cache-control"], "private, no-store");
    });

    await t.test(
        "counts one dated terminal outcome per review and excludes reopened and undated reviews",
        async () => {
            const response = await query(alice);
            const body = expectStatus(response, 200, "analytics metrics");
            assert.deepEqual(body.totals, { projects: 1, teams: 2 });
            assert.deepEqual(body.outcomes, {
                completed: 3,
                approved: 2,
                changesRequested: 1,
                open: 2,
                approvalRate: 66.7,
                weeks: [
                    { date: "2026-05-04", approved: 1, changesRequested: 0 },
                    { date: "2026-05-11", approved: 1, changesRequested: 1 },
                ],
            });
            assert.deepEqual(body.filters.projects, [
                { _id: String(shared._id), name: shared.name, teamIds: [String(frontend._id)] },
            ]);
            assert.equal(
                body.filters.teams.some(({ _id }) => _id === String(backend._id)),
                false
            );
            assert.deepEqual(body.contributors, [{ id: aliceId, name: "Alice", count: 8 }]);
            assert.equal(response.headers["cache-control"], "private, no-store");
        }
    );

    await t.test(
        "deduplicates repeat runs, unchanged uploaded copies and equivalent findings",
        async () => {
            const { findings } = expectStatus(await query(alice), 200, "counted AI analyses");
            assert.equal(findings.count, 3);
            assert.equal(findings.score, 98);
            assert.equal(findings.analyzedSamples, 3);
            assert.equal(findings.scoredSamples, 2);
            assert.equal(count(findings.categories, "Code Quality"), 1);
            assert.equal(count(findings.categories, "Performance"), 1);
            assert.equal(count(findings.categories, "Bugs"), 1);
            assert.equal(count(findings.categories, "Best Practices"), 0);
            assert.equal(count(findings.severities, "Critical"), 0);
            assert.equal(count(findings.severities, "Medium"), 1);
            assert.equal(count(findings.severities, "Low"), 2);
            assert.deepEqual(findings.trend, [
                { date: "2026-05-10", findings: 3, score: 81 },
                { date: "2026-05-11", findings: 3, score: 98 },
            ]);
        }
    );

    await t.test(
        "team, project and date filters also scope scores and terminal outcomes",
        async () => {
            const body = expectStatus(
                await query(bob, {
                    projectId: String(shared._id),
                    teamId: String(backend._id),
                    to: period.from,
                }),
                200,
                "shared project backend slice"
            );
            assert.deepEqual(body.totals, { projects: 1, teams: 1 });
            assert.equal(body.outcomes.approvalRate, 100);
            assert.equal(body.findings.score, null);
            assert.equal(count(body.findings.categories, "Best Practices"), 1);
            assert.equal(count(body.findings.severities, "Info"), 1);
            assert.deepEqual(body.contributors, [{ id: bobId, name: "Bob", count: 1 }]);

            const narrow = expectStatus(
                await query(alice, { from: period.to }),
                200,
                "last day slice"
            );
            assert.equal(narrow.outcomes.completed, 2);
            assert.equal(narrow.outcomes.approvalRate, 50);
            assert.equal(narrow.findings.score, 98);
            const afterReopen = expectStatus(
                await query(alice, { from: "2026-05-12", to: "2026-05-12" }),
                200,
                "after reopen"
            );
            assert.equal(afterReopen.outcomes.completed, 0);
            assert.equal(afterReopen.outcomes.open, 1);
            assert.equal(afterReopen.findings.score, null);
        }
    );

    await t.test(
        "keeps empty scopes private and returns no score or rate without data",
        async () => {
            const unknown = String(new Types.ObjectId());
            for (const filters of [
                { projectId: String(privateProject._id) },
                { projectId: unknown },
                { teamId: String(backend._id), projectId: String(shared._id) },
                { teamId: unknown },
            ]) {
                const body = expectStatus(await query(alice, filters), 404, "unavailable filter");
                assert.deepEqual(body, { message: "Analytics filter not found." });
            }
            const empty = expectStatus(await query(outsider), 200, "outsider data");
            assert.deepEqual(empty.totals, { projects: 0, teams: 0 });
            assert.equal(empty.outcomes.approvalRate, null);
            assert.equal(empty.findings.score, null);
            assert.deepEqual(empty.findings.trend, []);
            assert.deepEqual(empty.contributors, []);
            for (const field of ["projects", "teams"]) assert.deepEqual(empty.filters[field], []);
            assert.ok(empty.findings.categories.every(({ count }) => count === 0));
            const mismatch = expectStatus(
                await query(alice, { projectId: String(shared._id), teamId: String(spare._id) }),
                200,
                "empty team/project intersection"
            );
            assert.deepEqual(mismatch.totals, { projects: 0, teams: 0 });
            assert.equal(mismatch.outcomes.completed, 0);
        }
    );

    await t.test("validates date filters and switches long trend ranges to UTC weeks", async () => {
        for (const filters of [
            { projectId: "not-an-id" },
            { teamId: [String(frontend._id), String(frontend._id)] },
            { from: "2026-02-30" },
            { from: "2026-05-12" },
            { from: "2025-01-01" },
        ]) {
            expectStatus(await query(alice, filters), 400, "malformed analytics filter");
        }
        const defaults = expectStatus(
            await withAuth(context.app, alice.token).get(endpoint),
            200,
            "default dates"
        );
        assert.equal(
            Date.parse(defaults.filters.to) - Date.parse(defaults.filters.from),
            27 * 86400000
        );
        const wide = expectStatus(
            await query(alice, { from: "2026-04-01" }),
            200,
            "weekly trend data"
        );
        assert.equal(wide.findings.unit, "week");
        assert.deepEqual(
            wide.findings.trend.map(({ date }) => date),
            ["2026-05-04", "2026-05-11"]
        );
    });

    await t.test("stops counting a team's data after membership is removed", async () => {
        await Team.updateOne({ _id: frontend._id }, { $pull: { members: aliceId } });
        const body = expectStatus(await query(alice), 200, "updated membership");
        assert.deepEqual(body.totals, { projects: 0, teams: 1 });
        assert.equal(body.findings.count, 0);
        assert.equal(body.outcomes.completed, 0);
        assert.deepEqual(body.contributors, []);
        assert.deepEqual(body.filters.projects, []);
    });
});

test("quality heuristic handles analyzed clean code, missing size and a bounded penalty", () => {
    assert.equal(qualityScore({ lines: 0, penalty: 0 }), null);
    assert.equal(qualityScore({ lines: 10, penalty: 0 }), 100);
    assert.equal(qualityScore({ lines: 20, penalty: 12 }), 88);
    assert.equal(qualityScore({ lines: 200, penalty: 12 }), 94);
    assert.equal(qualityScore({ lines: 100, penalty: 120 }), 0);
});

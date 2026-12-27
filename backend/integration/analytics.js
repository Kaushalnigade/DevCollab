const assert = require("node:assert/strict");
const test = require("node:test");
const { Types } = require("mongoose");
const request = require("supertest");

const Team = require("../models/Team");
const Project = require("../models/Project");
const Review = require("../models/Review");
const ReviewActivity = require("../models/ReviewActivity");
const AIReviewHistory = require("../models/AIReviewHistory");
const { createTestContext } = require("./support/testContext");
const { expectStatus, registerAndLogin, withAuth } = require("./support/fixtures");

const endpoint = "/api/analytics";
const period = { from: "2026-05-10", to: "2026-05-11" };
const issue = (category, severity) => ({ category, severity, issue: "Synthetic finding" });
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
            createdAt: new Date("2026-05-10T00:00:00.000Z"),
            ...fields,
        });
    const [approved, legacy, old, privateTeamReview, privateReview, late, changed] =
        await Promise.all([
            saveReview({
                status: "Approved",
                team: frontend._id,
                aiReview: { issues: [issue("Bug", "High")] },
            }),
            saveReview({ status: "Open" }),
            saveReview({
                status: "Approved",
                team: frontend._id,
                createdAt: new Date("2026-05-09T23:59:59.999Z"),
            }),
            saveReview({ status: "Approved", team: backend._id, createdBy: bobId }),
            saveReview({
                status: "Approved",
                team: backend._id,
                project: privateProject._id,
                createdBy: bobId,
            }),
            saveReview({
                status: "Approved",
                team: frontend._id,
                createdAt: new Date("2026-05-12T00:00:00.000Z"),
            }),
            saveReview({
                status: "Changes Requested",
                team: frontend._id,
                createdAt: new Date("2026-05-11T23:59:59.999Z"),
            }),
        ]);

    const addActivity = (review, performedBy, createdAt, action = "Comment Added") =>
        ReviewActivity.create({ review, performedBy, createdAt: new Date(createdAt), action });
    const addHistory = (review, reviewedBy, createdAt, issues) =>
        AIReviewHistory.create({
            review,
            file: new Types.ObjectId(),
            reviewedBy,
            createdAt: new Date(createdAt),
            aiReview: { issues },
        });
    const firstDay = "2026-05-10T01:00:00Z";
    const lastDay = "2026-05-11T23:59:59.999Z";
    const orphan = new Types.ObjectId();
    await Promise.all([
        addActivity(approved._id, aliceId, firstDay, "Review Created"),
        addActivity(legacy._id, aliceId, firstDay),
        addActivity(old._id, aliceId, lastDay),
        addActivity(changed._id, aliceId, lastDay, "Status Changed"),
        addActivity(privateTeamReview._id, bobId, firstDay),
        addActivity(privateReview._id, bobId, firstDay),
        addActivity(late._id, aliceId, "2026-05-12T00:00:00.000Z"),
        addActivity(orphan, bobId, firstDay),
        addHistory(approved._id, aliceId, firstDay, [
            issue("Bug", "High"),
            issue("Security", "Critical"),
        ]),
        addHistory(old._id, aliceId, lastDay, [issue("Bug", "Low")]),
        addHistory(privateTeamReview._id, bobId, firstDay, [issue("Best Practice", "Info")]),
        addHistory(privateReview._id, bobId, firstDay, [issue("Performance", "High")]),
        addHistory(orphan, bobId, firstDay, [issue("Code Quality", "Low")]),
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
        "counts scoped reviews, events and saved AI runs at inclusive UTC boundaries",
        async () => {
            const response = await query(alice);
            const body = expectStatus(response, 200, "analytics metrics");
            assert.deepEqual(body.totals, { projects: 1, teams: 2, reviews: 3 });
            assert.equal(body.approvalRate, 33.3);
            assert.deepEqual(body.statuses, [
                { label: "Open", count: 1 },
                { label: "Approved", count: 1 },
                { label: "Changes Requested", count: 1 },
            ]);
            assert.deepEqual(body.activity, [
                { date: "2026-05-10", count: 2 },
                { date: "2026-05-11", count: 2 },
            ]);
            assert.equal(count(body.findings.categories, "Bug"), 2);
            assert.equal(count(body.findings.categories, "Security"), 1);
            assert.equal(count(body.findings.categories, "Performance"), 0);
            assert.equal(count(body.findings.categories, "Best Practice"), 0);
            assert.equal(count(body.findings.severities, "Critical"), 1);
            assert.equal(count(body.findings.severities, "High"), 1);
            assert.deepEqual(body.contributors, [{ id: aliceId, name: "Alice", count: 4 }]);
            assert.deepEqual(body.filters.projects, [
                { _id: String(shared._id), name: shared.name, teamIds: [String(frontend._id)] },
            ]);
            assert.equal(
                body.filters.teams.some(({ _id }) => _id === String(backend._id)),
                false
            );
            assert.equal(response.headers["cache-control"], "private, no-store");
        }
    );

    await t.test("scopes the selected team, project and date independently", async () => {
        const body = expectStatus(
            await query(bob, {
                projectId: String(shared._id),
                teamId: String(backend._id),
                from: period.from,
                to: period.from,
            }),
            200,
            "shared project backend slice"
        );
        assert.deepEqual(body.totals, { projects: 1, teams: 1, reviews: 1 });
        assert.equal(body.approvalRate, 100);
        assert.deepEqual(body.activity, [{ date: period.from, count: 1 }]);
        assert.equal(count(body.findings.categories, "Best Practice"), 1);
        assert.deepEqual(body.contributors, [{ id: bobId, name: "Bob", count: 1 }]);
        const narrow = expectStatus(
            await query(alice, { from: period.to, to: period.to }),
            200,
            "last day slice"
        );
        assert.equal(narrow.totals.reviews, 1);
        assert.equal(narrow.approvalRate, 0);
        assert.equal(count(narrow.findings.severities, "Low"), 1);
    });

    await t.test(
        "does not reveal unauthorized resources through filters or empty datasets",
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
            assert.deepEqual(empty.totals, { projects: 0, teams: 0, reviews: 0 });
            assert.equal(empty.approvalRate, null);
            for (const field of ["activity", "contributors"]) assert.deepEqual(empty[field], []);
            for (const field of ["projects", "teams"]) assert.deepEqual(empty.filters[field], []);
            assert.ok(empty.findings.categories.every(({ count }) => count === 0));
            const mismatch = expectStatus(
                await query(alice, {
                    projectId: String(shared._id),
                    teamId: String(spare._id),
                }),
                200,
                "empty team/project intersection"
            );
            assert.deepEqual(mismatch.totals, { projects: 0, teams: 0, reviews: 0 });
        }
    );

    await t.test("validates filters and prevents excessive date ranges", async () => {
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
            29 * 86400000
        );
    });

    await t.test("stops counting a team's data after membership is removed", async () => {
        await Team.updateOne({ _id: frontend._id }, { $pull: { members: aliceId } });
        const body = expectStatus(await query(alice), 200, "updated membership");
        assert.deepEqual(body.totals, { projects: 0, teams: 1, reviews: 0 });
        assert.deepEqual(body.contributors, []);
        assert.deepEqual(body.filters.projects, []);
    });
});

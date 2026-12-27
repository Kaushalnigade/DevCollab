import assert from "node:assert/strict";
import test from "node:test";
import {
    analyticsDateError,
    bucketActivity,
    defaultAnalyticsFilters,
    projectsForTeam,
} from "./analytics.js";

test("analytics defaults use 30 UTC calendar days across a month boundary", () => {
    assert.deepEqual(defaultAnalyticsFilters(Date.parse("2026-03-01T02:00:00Z")), {
        projectId: "",
        teamId: "",
        from: "2026-01-31",
        to: "2026-03-01",
    });
});

test("analytics project options contain only projects for the selected team", () => {
    const projects = [{ teamIds: ["a", "b"] }, { teamIds: ["b"] }];
    assert.deepEqual(projectsForTeam(projects, "a"), [projects[0]]);
    assert.deepEqual(projectsForTeam(projects, "c"), []);
    assert.deepEqual(projectsForTeam(projects, ""), projects);
});

test("analytics date filters catch reversed, incomplete and oversized ranges", () => {
    assert.ok(analyticsDateError({ from: "", to: "2026-05-12" }));
    assert.ok(analyticsDateError({ from: "2026-05-12", to: "2026-05-10" }));
    assert.ok(analyticsDateError({ from: "2024-01-01", to: "2025-01-01" }));
    assert.equal(analyticsDateError({ from: "2024-01-01", to: "2024-12-31" }), "");
});

test("analytics chart fills missing days without changing totals", () => {
    const series = bucketActivity(
        [
            { date: "2026-05-11", count: 3 },
            { date: "2026-05-09", count: 999 },
        ],
        "2026-05-10",
        "2026-05-12"
    );
    assert.deepEqual(
        series.map(({ count }) => count),
        [0, 3, 0]
    );
    assert.deepEqual(
        series.map(({ from }) => from),
        ["2026-05-10", "2026-05-11", "2026-05-12"]
    );
});

test("analytics chart groups lengthy periods into at most 30 bars", () => {
    const series = bucketActivity(
        [
            { date: "2026-01-01", count: 2 },
            { date: "2026-12-31", count: 5 },
        ],
        "2026-01-01",
        "2026-12-31"
    );
    assert.ok(series.length <= 30);
    assert.equal(series[0].from, "2026-01-01");
    assert.equal(series.at(-1).to, "2026-12-31");
    assert.equal(
        series.reduce((total, { count }) => total + count, 0),
        7
    );
});

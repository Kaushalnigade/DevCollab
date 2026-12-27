import assert from "node:assert/strict";
import test from "node:test";
import {
    analyticsDateError,
    chartBuckets,
    defaultAnalyticsFilters,
    presetDates,
    projectsForTeam,
    seriesPath,
} from "./analytics.js";

test("Analytics presets use inclusive UTC dates", () => {
    const now = Date.parse("2026-03-01T02:00:00Z");
    assert.deepEqual(defaultAnalyticsFilters(now), {
        projectId: "",
        teamId: "",
        period: "28",
        from: "2026-02-02",
        to: "2026-03-01",
    });
    for (const days of [7, 28, 56, 84]) {
        const { from, to } = presetDates(String(days), now);
        assert.equal((Date.parse(to) - Date.parse(from)) / 86400000 + 1, days);
    }
});

test("Analytics project options contain only projects for the selected team", () => {
    const projects = [{ teamIds: ["a", "b"] }, { teamIds: ["b"] }];
    assert.deepEqual(projectsForTeam(projects, "a"), [projects[0]]);
    assert.deepEqual(projectsForTeam(projects, "c"), []);
    assert.deepEqual(projectsForTeam(projects, ""), projects);
});

test("Analytics custom dates catch reversed, incomplete and oversized ranges", () => {
    assert.ok(analyticsDateError({ from: "", to: "2026-05-12" }));
    assert.ok(analyticsDateError({ from: "2026-05-12", to: "2026-05-10" }));
    assert.ok(analyticsDateError({ from: "2024-01-01", to: "2025-01-01" }));
    assert.equal(analyticsDateError({ from: "2024-01-01", to: "2024-12-31" }), "");
});

test("Weekly chart uses UTC Monday buckets and clips labels to the selected dates", () => {
    const rows = [{ date: "2026-05-11", approved: 3, changesRequested: 1 }];
    const series = chartBuckets(rows, "2026-05-10", "2026-05-12", "week");
    assert.deepEqual(series, [
        { date: "2026-05-04", from: "2026-05-10", to: "2026-05-10", values: null },
        { date: "2026-05-11", from: "2026-05-11", to: "2026-05-12", values: rows[0] },
    ]);
});

test("Quality chart preserves missing measurements as gaps and zero as measured", () => {
    assert.equal(seriesPath([null, 0, null, 100, 50], 100), "M26,100 M74,0 L98,50");
    assert.equal(seriesPath([85], 100), "M50,15");
    const series = chartBuckets([], "2026-05-10", "2026-05-12", "day");
    assert.equal(series.length, 3);
    assert.ok(series.every(({ values }) => values === null));
});

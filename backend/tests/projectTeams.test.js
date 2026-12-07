const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { normalizeTeamIds, getProjectTeamIds, projectHasTeam } = require("../utils/projectTeams");
const Project = require("../models/Project");

test("normalizes legacy single-team and multi-team inputs", () => {
    const first = new mongoose.Types.ObjectId().toString();
    const second = new mongoose.Types.ObjectId().toString();
    assert.deepEqual(normalizeTeamIds(undefined, first), { teamIds: [first] });
    assert.deepEqual(normalizeTeamIds([first, second]), { teamIds: [first, second] });
    assert.deepEqual(normalizeTeamIds([first, second], first), { teamIds: [first, second] });
});

test("rejects missing, malformed, and duplicate team ids", () => {
    const first = new mongoose.Types.ObjectId().toString();
    assert.match(normalizeTeamIds().error, /at least one team/i);
    assert.match(normalizeTeamIds([first, first]).error, /more than once/i);
    assert.match(normalizeTeamIds(["bad-id"]).error, /invalid/i);
});

test("project schema backfills legacy team into teams and deduplicates", async () => {
    const first = new mongoose.Types.ObjectId();
    const project = new Project({
        name: "Legacy",
        team: first,
        teams: [first, first],
        createdBy: new mongoose.Types.ObjectId(),
    });
    await project.validate();
    assert.deepEqual(project.teams.map(String), [String(first)]);
    assert.equal(String(project.team), String(first));
});

test("project schema retains multiple teams and chooses the first as legacy primary team", async () => {
    const first = new mongoose.Types.ObjectId();
    const second = new mongoose.Types.ObjectId();
    const project = new Project({
        name: "Shared",
        team: first,
        teams: [first, second],
        createdBy: new mongoose.Types.ObjectId(),
    });
    await project.validate();
    assert.deepEqual(project.teams.map(String), [String(first), String(second)]);
    assert.equal(String(project.team), String(first));
});

test("team helpers resolve both canonical and legacy project records", () => {
    const first = new mongoose.Types.ObjectId().toString();
    const second = new mongoose.Types.ObjectId().toString();
    assert.deepEqual(getProjectTeamIds({ team: first }), [first]);
    assert.deepEqual(getProjectTeamIds({ team: first, teams: [first, second] }), [first, second]);
    assert.equal(projectHasTeam({ teams: [first, second] }, second), true);
});

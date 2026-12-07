const test = require("node:test");
const assert = require("node:assert/strict");
const { mock } = require("node:test");
const mongoose = require("mongoose");
const Project = require("../models/Project");
const Team = require("../models/Team");
const controller = require("../controllers/projectController");

const id = () => new mongoose.Types.ObjectId();
const fakeProject = (teamIds) => {
    const project = {
        _id: id(),
        team: teamIds[0],
        teams: [...teamIds],
        createdBy: id(),
        name: "Shared project",
        populate: async () => project,
        save: async () => project,
    };
    return project;
};
const response = () => ({
    statusCode: 200,
    body: undefined,
    status(code) {
        this.statusCode = code;
        return this;
    },
    json(body) {
        this.body = body;
        return this;
    },
});
const mockTeamLookup = (membersById) => {
    mock.method(Team, "findById", (teamId) => ({
        select: async () => membersById.get(String(teamId)) || null,
    }));
};

test("creates a project with a single legacy teamId", async () => {
    const teamId = id();
    const userId = id();
    const team = { _id: teamId, name: "One team" };
    mock.method(Team, "find", async () => [team]);
    mockTeamLookup(new Map([[String(teamId), { ...team, createdBy: userId, members: [] }]]));
    let created;
    mock.method(Project, "create", async (value) => {
        created = value;
        return fakeProject([teamId]);
    });
    const res = response();
    await controller.createProject(
        { body: { name: "Shared project", teamId }, user: { _id: userId } },
        res
    );
    assert.equal(res.statusCode, 201);
    assert.equal(String(created.team), String(teamId));
    assert.deepEqual(created.teams.map(String), [String(teamId)]);
});

test("creates a project with multiple teams and rejects a team the user does not belong to", async (t) => {
    const first = id();
    const second = id();
    const userId = id();
    const teams = [
        { _id: first, name: "First" },
        { _id: second, name: "Second" },
    ];
    mock.method(Team, "find", async () => teams);
    mockTeamLookup(
        new Map([
            [String(first), { ...teams[0], createdBy: userId, members: [] }],
            [String(second), { ...teams[1], createdBy: id(), members: [] }],
        ])
    );
    const create = mock.method(Project, "create", async () => fakeProject([first, second]));
    const res = response();
    await controller.createProject(
        { body: { name: "Shared project", teamIds: [first, second] }, user: { _id: userId } },
        res
    );
    assert.equal(res.statusCode, 403);
    assert.equal(create.mock.callCount(), 0);
});

test("adds a team only when the requester belongs to both project and target team", async () => {
    const existing = id();
    const target = id();
    const userId = id();
    const project = fakeProject([existing]);
    mock.method(Project, "findById", async () => project);
    mockTeamLookup(
        new Map([
            [String(existing), { _id: existing, createdBy: userId, members: [] }],
            [String(target), { _id: target, createdBy: id(), members: [] }],
        ])
    );
    const save = mock.method(project, "save", async () => project);
    const res = response();
    await controller.addProjectTeam(
        { params: { projectId: project._id, teamId: target }, user: { _id: userId } },
        res
    );
    assert.equal(res.statusCode, 403);
    assert.equal(save.mock.callCount(), 0);
    assert.deepEqual(project.teams.map(String), [String(existing)]);
});

test("removes an assigned team while preserving the project's primary-team compatibility field", async () => {
    const primary = id();
    const second = id();
    const userId = id();
    const project = fakeProject([primary, second]);
    mock.method(Project, "findById", async () => project);
    mockTeamLookup(
        new Map([
            [String(primary), { _id: primary, createdBy: userId, members: [] }],
            [String(second), { _id: second, createdBy: id(), members: [] }],
        ])
    );
    const res = response();
    await controller.removeProjectTeam(
        { params: { projectId: project._id, teamId: String(primary) }, user: { _id: userId } },
        res
    );
    assert.equal(res.statusCode, 200);
    assert.deepEqual(project.teams.map(String), [String(second)]);
    assert.equal(String(project.team), String(second));
});

test("cannot remove the last team from a project", async () => {
    const onlyTeam = id();
    const userId = id();
    const project = fakeProject([onlyTeam]);
    mock.method(Project, "findById", async () => project);
    mockTeamLookup(
        new Map([[String(onlyTeam), { _id: onlyTeam, createdBy: userId, members: [] }]])
    );
    const save = mock.method(project, "save", async () => project);
    const res = response();
    await controller.removeProjectTeam(
        { params: { projectId: project._id, teamId: String(onlyTeam) }, user: { _id: userId } },
        res
    );
    assert.equal(res.statusCode, 400);
    assert.equal(save.mock.callCount(), 0);
});

test("lists projects associated with a team for that team's member", async () => {
    const teamId = id();
    const userId = id();
    const project = fakeProject([teamId]);
    mockTeamLookup(new Map([[String(teamId), { _id: teamId, createdBy: userId, members: [] }]]));
    mock.method(Project, "find", () => ({ sort: async () => [project] }));
    const res = response();
    await controller.getProjectsByTeam(
        { params: { teamId: String(teamId) }, user: { _id: userId } },
        res
    );
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.length, 1);
});

test("rejects an invalid team id when listing projects", async () => {
    const res = response();
    await controller.getProjectsByTeam(
        { params: { teamId: "not-an-id" }, user: { _id: id() } },
        res
    );
    assert.equal(res.statusCode, 400);
});

test("replaces a project's teams and keeps the first new team as primary", async () => {
    const existing = id();
    const nextPrimary = id();
    const nextSecondary = id();
    const userId = id();
    const project = fakeProject([existing]);
    const teams = [
        { _id: nextPrimary, name: "Next primary" },
        { _id: nextSecondary, name: "Next secondary" },
    ];
    mock.method(Project, "findById", async () => project);
    mock.method(Team, "find", async () => teams);
    mockTeamLookup(
        new Map([
            [String(existing), { _id: existing, createdBy: userId, members: [] }],
            [String(nextPrimary), { _id: nextPrimary, createdBy: userId, members: [] }],
            [String(nextSecondary), { _id: nextSecondary, createdBy: userId, members: [] }],
        ])
    );
    const res = response();
    await controller.updateProjectTeams(
        {
            params: { projectId: String(project._id) },
            body: { teamIds: [nextPrimary, nextSecondary] },
            user: { _id: userId },
        },
        res
    );
    assert.equal(res.statusCode, 200);
    assert.deepEqual(project.teams.map(String), [String(nextPrimary), String(nextSecondary)]);
    assert.equal(String(project.team), String(nextPrimary));
});
const { isProjectMember } = require("../utils/projectAccess");

test("a member of any assigned team can access the shared project", async () => {
    const first = id();
    const second = id();
    const userId = id();
    mockTeamLookup(
        new Map([
            [String(first), { _id: first, createdBy: id(), members: [] }],
            [String(second), { _id: second, createdBy: id(), members: [userId] }],
        ])
    );
    assert.equal(await isProjectMember({ team: first, teams: [first, second] }, userId), true);
});

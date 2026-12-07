const assert = require("node:assert/strict");
const request = require("supertest");

const expectStatus = (response, status, description) => {
    assert.equal(
        response.status,
        status,
        `${description}: expected ${status}, received ${response.status}: ${JSON.stringify(response.body)}`
    );
    return response.body;
};

const registerAndLogin = async (app, { name, email, password = "test-password-123" }) => {
    const registered = await request(app)
        .post("/api/auth/register")
        .send({ name, email, password });
    expectStatus(registered, 201, "register synthetic user");

    const login = await request(app).post("/api/auth/login").send({ email, password });
    expectStatus(login, 200, "login synthetic user");

    return {
        user: registered.body.user,
        token: login.body.token,
        email,
        password,
    };
};

const withAuth = (app, token) => ({
    get: (url) => request(app).get(url).set("Authorization", `Bearer ${token}`),
    post: (url) => request(app).post(url).set("Authorization", `Bearer ${token}`),
    patch: (url) => request(app).patch(url).set("Authorization", `Bearer ${token}`),
    put: (url) => request(app).put(url).set("Authorization", `Bearer ${token}`),
    delete: (url) => request(app).delete(url).set("Authorization", `Bearer ${token}`),
});

const createTeam = async (app, owner, name = "Synthetic team") => {
    const response = await withAuth(app, owner.token).post("/api/teams").send({ name });
    expectStatus(response, 201, "create synthetic team");
    return response.body;
};

const addTeamMember = async (app, owner, teamId, memberEmail) => {
    const response = await withAuth(app, owner.token)
        .post(`/api/teams/${teamId}/members`)
        .send({ email: memberEmail });
    expectStatus(response, 200, "add synthetic team member");
    return response.body;
};

const createProject = async (app, owner, teamId, name = "Synthetic project") => {
    const response = await withAuth(app, owner.token)
        .post("/api/projects")
        .send({ name, description: "Integration fixture", teamIds: [teamId] });
    expectStatus(response, 201, "create synthetic project");
    return response.body.project;
};

const createReview = async (app, owner, projectId, teamId) => {
    const response = await withAuth(app, owner.token).post("/api/reviews").send({
        title: "Synthetic review",
        description: "Infrastructure smoke fixture",
        projectId,
        teamId,
    });
    expectStatus(response, 201, "create synthetic review");
    return response.body;
};

module.exports = {
    addTeamMember,
    createProject,
    createReview,
    createTeam,
    expectStatus,
    registerAndLogin,
    withAuth,
};

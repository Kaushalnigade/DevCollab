const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const Team = require("../models/Team");
const User = require("../models/User");
const Project = require("../models/Project");
const Review = require("../models/Review");
const File = require("../models/File");
const Invitation = require("../models/Invitation");
const Notification = require("../models/Notification");
const Activity = require("../models/Activity");
const notificationUtils = require("../utils/notifications");
const teamsController = require("../controllers/teamController");
const invitationsController = require("../controllers/invitationController");

const createResponse = () => ({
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

const teamRecord = (ownerId, members = []) => ({
    _id: new mongoose.Types.ObjectId(),
    name: "Design team",
    createdBy: ownerId,
    members: [...members],
    save: async () => {},
    populate: async () => {},
});

const mockSession = (t, projectExists = null) => {
    const session = {
        async withTransaction(callback) {
            await callback();
        },
        async endSession() {},
    };
    t.mock.method(mongoose, "startSession", async () => session);
    t.mock.method(Project, "exists", () => ({ session: async () => projectExists }));
    t.mock.method(Team, "deleteOne", async () => ({ deletedCount: 1 }));
    t.mock.method(Invitation, "find", () => ({
        select() {
            return this;
        },
        session: async () => [],
    }));
    t.mock.method(Invitation, "deleteMany", async () => ({ deletedCount: 0 }));
    t.mock.method(Notification, "deleteMany", async () => ({ deletedCount: 0 }));
    t.mock.method(Activity, "deleteMany", async () => ({ deletedCount: 0 }));
    return session;
};

test("team owner can update the team name", async (t) => {
    const ownerId = new mongoose.Types.ObjectId();
    const team = teamRecord(ownerId);
    t.mock.method(Team, "findById", async () => team);

    const response = createResponse();
    await teamsController.updateTeam(
        {
            params: { id: String(team._id) },
            body: { name: "Platform team" },
            user: { _id: ownerId },
        },
        response
    );

    assert.equal(response.statusCode, 200);
    assert.equal(team.name, "Platform team");
});

test("authenticated user can create a team as its owner and initial member", async (t) => {
    const ownerId = new mongoose.Types.ObjectId();
    const create = t.mock.method(Team, "create", async (values) => values);
    const response = createResponse();

    await teamsController.createTeam(
        {
            body: { name: "  New team  ", createdBy: new mongoose.Types.ObjectId(), members: [] },
            user: { _id: ownerId },
        },
        response
    );

    assert.equal(response.statusCode, 201);
    assert.equal(create.mock.calls[0].arguments[0].name, "New team");
    assert.equal(String(create.mock.calls[0].arguments[0].createdBy), String(ownerId));
    assert.deepEqual(create.mock.calls[0].arguments[0].members, [ownerId]);
});

test("team members and unrelated users cannot perform owner-only operations", async (t) => {
    const ownerId = new mongoose.Types.ObjectId();
    const memberId = new mongoose.Types.ObjectId();
    const unrelatedId = new mongoose.Types.ObjectId();
    const team = teamRecord(ownerId, [memberId]);
    let deletionQuery = false;
    t.mock.method(Team, "findById", () => {
        if (deletionQuery) return { session: async () => team };
        return Promise.resolve(team);
    });

    const memberUpdate = createResponse();
    await teamsController.updateTeam(
        {
            params: { id: String(team._id) },
            body: { name: "Changed by member" },
            user: { _id: memberId },
        },
        memberUpdate
    );
    assert.equal(memberUpdate.statusCode, 403);
    assert.equal(team.name, "Design team");

    const unrelatedUpdate = createResponse();
    await teamsController.updateTeam(
        {
            params: { id: String(team._id) },
            body: { name: "Changed by unrelated user" },
            user: { _id: unrelatedId },
        },
        unrelatedUpdate
    );
    assert.equal(unrelatedUpdate.statusCode, 403);
    assert.equal(team.name, "Design team");

    const outsiderAdd = createResponse();
    const userLookup = t.mock.method(User, "findOne", async () => ({ _id: unrelatedId }));
    const add = t.mock.method(Team, "updateOne", async () => ({ matchedCount: 1 }));
    await teamsController.addMember(
        {
            params: { id: String(team._id) },
            body: { email: "person@example.com" },
            user: { _id: unrelatedId },
        },
        outsiderAdd
    );
    assert.equal(outsiderAdd.statusCode, 403);
    assert.equal(userLookup.mock.callCount(), 0);
    assert.equal(add.mock.callCount(), 0);

    const outsiderDelete = createResponse();
    mockSession(t);
    const deleteCall = Team.deleteOne;
    deletionQuery = true;
    await teamsController.deleteTeam(
        {
            params: { id: String(team._id) },
            user: { _id: unrelatedId },
        },
        outsiderDelete
    );
    assert.equal(outsiderDelete.statusCode, 403);
    assert.equal(deleteCall.mock.callCount(), 0);
});

test("team details are limited to owners and members", async (t) => {
    const ownerId = new mongoose.Types.ObjectId();
    const memberId = new mongoose.Types.ObjectId();
    const outsiderId = new mongoose.Types.ObjectId();
    const team = teamRecord(ownerId, [memberId]);
    t.mock.method(Team, "findById", async () => team);

    const outsiderResponse = createResponse();
    await teamsController.getTeamById(
        {
            params: { id: String(team._id) },
            user: { _id: outsiderId },
        },
        outsiderResponse
    );
    assert.equal(outsiderResponse.statusCode, 403);

    const memberResponse = createResponse();
    await teamsController.getTeamById(
        {
            params: { id: String(team._id) },
            user: { _id: memberId },
        },
        memberResponse
    );
    assert.equal(memberResponse.statusCode, 200);
});

test("team updates reject ownership and membership changes", async (t) => {
    const ownerId = new mongoose.Types.ObjectId();
    const otherId = new mongoose.Types.ObjectId();
    const team = teamRecord(ownerId);
    const save = t.mock.method(team, "save", async () => {});
    t.mock.method(Team, "findById", async () => team);

    const response = createResponse();
    await teamsController.updateTeam(
        {
            params: { id: String(team._id) },
            body: { name: "Renamed", createdBy: otherId },
            user: { _id: ownerId },
        },
        response
    );

    assert.equal(response.statusCode, 400);
    assert.equal(team.createdBy, ownerId);
    assert.equal(save.mock.callCount(), 0);
});

test("ownership transfer grants team management to the new owner", async (t) => {
    const oldOwnerId = new mongoose.Types.ObjectId();
    const newOwnerId = new mongoose.Types.ObjectId();
    const team = teamRecord(newOwnerId, [oldOwnerId, newOwnerId]);
    t.mock.method(Team, "findById", async () => team);

    const newOwnerResponse = createResponse();
    await teamsController.updateTeam(
        {
            params: { id: String(team._id) },
            body: { name: "Transferred team" },
            user: { _id: newOwnerId },
        },
        newOwnerResponse
    );
    assert.equal(newOwnerResponse.statusCode, 200);

    const oldOwnerResponse = createResponse();
    await teamsController.updateTeam(
        {
            params: { id: String(team._id) },
            body: { name: "Old owner change" },
            user: { _id: oldOwnerId },
        },
        oldOwnerResponse
    );
    assert.equal(oldOwnerResponse.statusCode, 403);
});

test("owner can add a member atomically and duplicate membership is rejected", async (t) => {
    const ownerId = new mongoose.Types.ObjectId();
    const targetId = new mongoose.Types.ObjectId();
    const team = teamRecord(ownerId);
    const selectedTeam = { current: team };
    t.mock.method(Team, "findById", async () => selectedTeam.current);
    t.mock.method(User, "findOne", async () => ({ _id: targetId }));
    const update = t.mock.method(Team, "updateOne", async () => ({ matchedCount: 1 }));

    const response = createResponse();
    await teamsController.addMember(
        {
            params: { id: String(team._id) },
            body: { email: "TARGET@example.com" },
            user: { _id: ownerId },
        },
        response
    );

    assert.equal(response.statusCode, 200);
    assert.deepEqual(update.mock.calls[0].arguments[1], { $addToSet: { members: targetId } });
    assert.equal(
        team.members.some((member) => String(member) === String(targetId)),
        true
    );

    const duplicateTeam = teamRecord(ownerId, [targetId]);
    selectedTeam.current = duplicateTeam;
    const duplicateUpdate = Team.updateOne;
    const duplicateResponse = createResponse();
    await teamsController.addMember(
        {
            params: { id: String(duplicateTeam._id) },
            body: { email: "target@example.com" },
            user: { _id: ownerId },
        },
        duplicateResponse
    );
    assert.equal(duplicateResponse.statusCode, 400);
    assert.equal(duplicateUpdate.mock.callCount(), 1);
});

test("only the owner can remove members and the owner cannot remove themselves", async (t) => {
    const ownerId = new mongoose.Types.ObjectId();
    const memberId = new mongoose.Types.ObjectId();
    const team = teamRecord(ownerId, [ownerId, memberId]);
    t.mock.method(Team, "findById", async () => team);
    const update = t.mock.method(Team, "updateOne", async () => ({ matchedCount: 1 }));

    const memberResponse = createResponse();
    await teamsController.removeMember(
        {
            params: { id: String(team._id), memberId: String(memberId) },
            user: { _id: memberId },
        },
        memberResponse
    );
    assert.equal(memberResponse.statusCode, 403);
    assert.equal(update.mock.callCount(), 0);

    const ownerResponse = createResponse();
    await teamsController.removeMember(
        {
            params: { id: String(team._id), memberId: String(ownerId) },
            user: { _id: ownerId },
        },
        ownerResponse
    );
    assert.equal(ownerResponse.statusCode, 400);
    assert.equal(update.mock.callCount(), 0);
});

test("owner can remove a member by ObjectId string", async (t) => {
    const ownerId = new mongoose.Types.ObjectId();
    const memberId = new mongoose.Types.ObjectId();
    const team = teamRecord(ownerId, [ownerId, memberId]);
    t.mock.method(Team, "findById", async () => team);
    const update = t.mock.method(Team, "updateOne", async () => ({ matchedCount: 1 }));

    const response = createResponse();
    await teamsController.removeMember(
        {
            params: { id: String(team._id), memberId: String(memberId) },
            user: { _id: ownerId },
        },
        response
    );

    assert.equal(response.statusCode, 200);
    assert.deepEqual(update.mock.calls[0].arguments[1], { $pull: { members: String(memberId) } });
    assert.equal(
        team.members.some((member) => String(member) === String(memberId)),
        false
    );
});

test("team deletion is blocked for non-owners and for single- or multi-team project references", async (t) => {
    const ownerId = new mongoose.Types.ObjectId();
    const outsiderId = new mongoose.Types.ObjectId();
    const team = teamRecord(ownerId);
    t.mock.method(Team, "findById", () => ({ session: async () => team }));
    const projectQuery = t.mock.method(Project, "exists", () => ({
        session: async () => ({ _id: new mongoose.Types.ObjectId() }),
    }));
    const session = {
        async withTransaction(callback) {
            await callback();
        },
        async endSession() {},
    };
    t.mock.method(mongoose, "startSession", async () => session);
    t.mock.method(Team, "deleteOne", async () => ({ deletedCount: 1 }));
    t.mock.method(Review, "exists", () => ({ session: async () => null }));
    t.mock.method(File, "exists", () => ({ session: async () => null }));
    t.mock.method(Invitation, "find", () => ({
        select() {
            return this;
        },
        session: async () => [],
    }));
    t.mock.method(Invitation, "deleteMany", async () => ({ deletedCount: 0 }));
    t.mock.method(Notification, "deleteMany", async () => ({ deletedCount: 0 }));
    t.mock.method(Activity, "deleteMany", async () => ({ deletedCount: 0 }));
    const deleteTeam = Team.deleteOne;

    const outsiderResponse = createResponse();
    await teamsController.deleteTeam(
        {
            params: { id: String(team._id) },
            user: { _id: outsiderId },
        },
        outsiderResponse
    );
    assert.equal(outsiderResponse.statusCode, 403);
    assert.equal(projectQuery.mock.callCount(), 0);
    assert.equal(deleteTeam.mock.callCount(), 0);

    const ownerResponse = createResponse();
    await teamsController.deleteTeam(
        {
            params: { id: String(team._id) },
            user: { _id: ownerId },
        },
        ownerResponse
    );
    assert.equal(ownerResponse.statusCode, 409);
    const dependencyFilter = projectQuery.mock.calls[0].arguments[0];
    assert.deepEqual(
        dependencyFilter.$or.map((condition) => Object.keys(condition)[0]),
        ["team", "teams"]
    );
    assert.equal(deleteTeam.mock.callCount(), 0);
    assert.ok(session);
});

test("owner can delete a team after projects are detached and team-linked data is cleaned", async (t) => {
    const ownerId = new mongoose.Types.ObjectId();
    const team = teamRecord(ownerId);
    const session = {
        async withTransaction(callback) {
            await callback();
        },
        async endSession() {},
    };
    t.mock.method(mongoose, "startSession", async () => session);
    t.mock.method(Team, "findById", () => ({ session: async () => team }));
    t.mock.method(Project, "exists", () => ({ session: async () => null }));
    t.mock.method(Review, "exists", () => ({ session: async () => null }));
    t.mock.method(File, "exists", () => ({ session: async () => null }));
    const deleteTeam = t.mock.method(Team, "deleteOne", async () => ({ deletedCount: 1 }));
    t.mock.method(Invitation, "find", () => ({
        select() {
            return this;
        },
        session: async () => [],
    }));
    const deleteInvitations = t.mock.method(Invitation, "deleteMany", async () => ({
        deletedCount: 0,
    }));
    const deleteActivities = t.mock.method(Activity, "deleteMany", async () => ({
        deletedCount: 0,
    }));
    t.mock.method(Notification, "deleteMany", async () => ({ deletedCount: 0 }));

    const response = createResponse();
    await teamsController.deleteTeam(
        {
            params: { id: String(team._id) },
            user: { _id: ownerId },
        },
        response
    );

    assert.equal(response.statusCode, 200);
    assert.equal(deleteTeam.mock.callCount(), 1);
    assert.equal(deleteInvitations.mock.callCount(), 1);
    assert.equal(deleteActivities.mock.callCount(), 1);
});

test("only a team owner can send invitations", async (t) => {
    const ownerId = new mongoose.Types.ObjectId();
    const memberId = new mongoose.Types.ObjectId();
    const team = teamRecord(ownerId, [memberId]);
    t.mock.method(Team, "findById", async () => team);
    const receiverLookup = t.mock.method(User, "findOne", async () => ({
        _id: new mongoose.Types.ObjectId(),
    }));
    const invitationCreate = t.mock.method(Invitation, "create", async () => ({
        _id: new mongoose.Types.ObjectId(),
    }));
    t.mock.method(notificationUtils, "notifyUser", async () => ({}));

    const response = createResponse();
    await invitationsController.sendInvitation(
        {
            body: { teamId: String(team._id), email: "invite@example.com" },
            user: { _id: memberId },
        },
        response
    );

    assert.equal(response.statusCode, 403);
    assert.equal(receiverLookup.mock.callCount(), 0);
    assert.equal(invitationCreate.mock.callCount(), 0);
});

test("invitation acceptance adds membership once and marks the invitation accepted", async (t) => {
    const ownerId = new mongoose.Types.ObjectId();
    const receiverId = new mongoose.Types.ObjectId();
    const team = teamRecord(ownerId);
    const invitation = {
        _id: new mongoose.Types.ObjectId(),
        team: team._id,
        sender: ownerId,
        receiver: receiverId,
        status: "pending",
        save: async () => {},
    };
    t.mock.method(Invitation, "findById", async () => invitation);
    t.mock.method(Team, "findById", async () => team);
    const membershipUpdate = t.mock.method(Team, "updateOne", async () => ({ matchedCount: 1 }));
    t.mock.method(notificationUtils, "notifyUser", async () => ({}));

    const response = createResponse();
    await invitationsController.acceptInvitation(
        {
            params: { id: String(invitation._id) },
            user: { _id: receiverId, name: "New member" },
        },
        response
    );

    assert.equal(response.statusCode, 200);
    assert.equal(invitation.status, "accepted");
    assert.equal(membershipUpdate.mock.callCount(), 1);
    assert.deepEqual(membershipUpdate.mock.calls[0].arguments[1], {
        $addToSet: { members: receiverId },
    });
});

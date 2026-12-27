const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const test = require("node:test");
const request = require("supertest");
const { Types } = require("mongoose");

const File = require("../models/File");
const Team = require("../models/Team");
const Project = require("../models/Project");
const Review = require("../models/Review");
const ReviewActivity = require("../models/ReviewActivity");
const AIReviewHistory = require("../models/AIReviewHistory");
const Notification = require("../models/Notification");
const {
    registerAndLogin,
    createProject,
    createTeam,
    createReview,
    addTeamMember,
    expectStatus,
    withAuth,
} = require("./support/fixtures");
const { createTestContext } = require("./support/testContext");

test("release readiness on the existing isolated replica set", { timeout: 120000 }, async (t) => {
    const context = await createTestContext();
    t.after(() => context.close());

    await t.test("health requires a live MongoDB connection and returns no details", async () => {
        const unavailable = await request(context.app).get("/healthz");
        assert.deepEqual(expectStatus(unavailable, 503, "before database connection"), {
            status: "unavailable",
        });
        await context.connectDatabase();
        const available = await request(context.app).get("/healthz");
        assert.deepEqual(expectStatus(available, 200, "after database connection"), {
            status: "ok",
        });
        assert.equal(available.headers["cache-control"], "no-store");
    });

    const users = await Promise.all(
        ["Owner", "Member", "Outsider"].map((name) =>
            registerAndLogin(context.app, {
                name,
                email: name + "@example.test",
            })
        )
    );
    const [owner, member, outsider] = users.map(({ token }) => withAuth(context.app, token));
    const team = await createTeam(context.app, users[0], "Release group");
    const project = await createProject(context.app, users[0], team._id, "Release workspace");
    const projects = "/api/projects/" + project._id;
    const review = await createReview(context.app, users[0], project._id, team._id);
    const reviews = "/api/reviews/" + review._id;

    await t.test(
        "invitations, scoped reads, permissions and project editing work together",
        async () => {
            const created = expectStatus(
                await owner.post("/api/invitations").send({
                    teamId: team._id,
                    email: users[1].email,
                }),
                201,
                "team owner invitation"
            );
            const invitation = "/api/invitations/" + created.invitation._id;
            expectStatus(
                await outsider.get(invitation),
                404,
                "unrelated user cannot read invitation"
            );
            expectStatus(
                await outsider.patch(invitation + "/accept"),
                403,
                "unrelated user cannot accept"
            );
            expectStatus(await member.get(projects), 403, "invitee does not have access yet");
            expectStatus(await member.patch(invitation + "/accept"), 200, "recipient can accept");
            const edited = expectStatus(
                await member.patch(projects).send({ description: "Edited through the API" }),
                200,
                "existing member edit rule"
            );
            assert.equal(edited.project.description, "Edited through the API");
            expectStatus(
                await outsider.get(projects),
                403,
                "unrelated account has no project access"
            );
            const results = expectStatus(
                await member.get("/api/search").query({ q: "Release" }),
                200,
                "member search"
            );
            assert.ok(results.some((result) => result.path === "/projects/" + project._id));
            assert.deepEqual(
                expectStatus(
                    await outsider.get("/api/search").query({ q: "Release" }),
                    200,
                    "unrelated account search"
                ),
                []
            );
            expectStatus(
                await owner.delete("/api/teams/" + team._id),
                409,
                "attached team is protected"
            );
        }
    );

    await t.test(
        "comments, review status and notification ownership use current workspace access",
        async () => {
            expectStatus(await outsider.get(reviews), 403, "unrelated user cannot read review");
            expectStatus(
                await outsider.patch(reviews + "/status").send({ status: "Approved" }),
                403,
                "unrelated user cannot update status"
            );
            expectStatus(
                await member.patch(reviews + "/status").send({ status: "Invalid" }),
                400,
                "invalid review status"
            );
            const updated = expectStatus(
                await member.patch(reviews + "/status").send({ status: "Approved" }),
                200,
                "member can approve"
            );
            assert.equal(updated.status, "Approved");
            const comments = "/api/comments";
            expectStatus(
                await member.post(comments).send({ reviewId: review._id, content: "  " }),
                400,
                "blank comment"
            );
            expectStatus(
                await member
                    .post(comments)
                    .send({ reviewId: review._id, content: "a".repeat(5001) }),
                400,
                "oversized comment"
            );
            const comment = expectStatus(
                await member
                    .post(comments)
                    .send({ reviewId: review._id, content: "  Release feedback  " }),
                201,
                "member comment"
            );
            assert.equal(comment.content, "Release feedback");
            expectStatus(
                await owner.patch(comments + "/" + comment._id).send({ content: "Changed" }),
                403,
                "other author edit"
            );
            expectStatus(
                await outsider.get(comments + "/review/" + review._id),
                403,
                "unrelated user comments"
            );

            const notice = await Notification.create({
                sender: users[1].user._id,
                recipient: users[0].user._id,
                type: "comment",
                message: "Synthetic notification",
                link: "/reviews/" + review._id,
            });
            const inbox = "/api/notifications";
            const ownerInbox = expectStatus(
                await owner.get(inbox),
                200,
                "recipient notification list"
            );
            assert.ok(ownerInbox.notifications.some(({ _id }) => _id === String(notice._id)));
            const outsiderInbox = expectStatus(
                await outsider.get(inbox),
                200,
                "unrelated notification list"
            );
            assert.deepEqual(outsiderInbox.notifications, []);
            const foreignWrite = await outsider.patch(inbox + "/" + notice._id + "/read");
            assert.ok([403, 404].includes(foreignWrite.status));
            expectStatus(
                await owner.patch(inbox + "/" + notice._id + "/read"),
                200,
                "recipient can read notification"
            );
        }
    );

    await t.test(
        "portable uploads and AI history work after a stored path changes hosts",
        async () => {
            const upload = () =>
                owner
                    .post("/api/files/upload")
                    .field("projectId", project._id)
                    .field("teamId", team._id);
            const content = Buffer.from("const release = true;\n");
            expectStatus(
                await upload()
                    .field("clientUploadId", "release-case")
                    .field("extraField", "unused")
                    .attach("file", content, "release.js"),
                400,
                "multipart field budget"
            );
            expectStatus(
                await upload().attach("file", content, "release.exe"),
                400,
                "unsupported extension"
            );
            expectStatus(
                await upload().attach("file", Buffer.alloc(1024 * 1024 + 1), "release.js"),
                413,
                "upload bytes limit"
            );
            const response = expectStatus(
                await upload().attach("file", content, "release.js"),
                201,
                "persistent-upload route"
            );
            const id = response.file._id;
            assert.equal(response.file.fileUrl, undefined);
            await File.updateOne(
                { _id: id },
                { $set: { fileUrl: "D:\\synthetic\\uploads\\" + response.file.fileName } }
            );
            const download = "/api/files/download/" + id;
            expectStatus(await outsider.get(download), 403, "unrelated user cannot download");
            const memberFile = await member.get(download);
            expectStatus(memberFile, 200, "download from isolated persistent directory");
            assert.match(
                memberFile.text || memberFile.body.toString("utf8"),
                /const release = true/
            );
            assert.equal(memberFile.headers["cache-control"], "private, no-store");
            expectStatus(
                await owner.post("/api/ai/files/" + id + "/reviews/" + review._id),
                200,
                "Gemini mock reads migrated upload"
            );
            const history = "/api/ai/history/" + review._id;
            expectStatus(await outsider.get(history), 403, "unrelated user cannot read AI history");
            assert.equal(
                expectStatus(await owner.get(history), 200, "project member AI history").count,
                1
            );
            await fs.unlink(path.join(context.uploadDirectory, response.file.fileName));
            assert.deepEqual(expectStatus(await member.get(download), 404, "missing blob"), {
                message: "Stored file not found",
            });
        }
    );

    await t.test(
        "only owners can delete empty projects; populated projects stay intact",
        async () => {
            expectStatus(await member.delete(projects), 403, "member cannot delete owner project");
            expectStatus(await owner.delete(projects), 409, "file and review guard");
            assert.ok(await Project.exists({ _id: project._id }));
            assert.ok(await Review.exists({ _id: review._id }));
            assert.ok(await File.exists({ project: project._id }));

            const emptyTeam = await createTeam(context.app, users[0], "Empty release group");
            const emptyProject = await createProject(
                context.app,
                users[0],
                emptyTeam._id,
                "Empty release workspace"
            );
            expectStatus(
                await owner.delete("/api/projects/" + emptyProject._id),
                200,
                "owner deletes empty project"
            );
            expectStatus(
                await owner.delete("/api/teams/" + emptyTeam._id),
                200,
                "owner deletes detached empty team"
            );
            assert.equal(await Team.exists({ _id: emptyTeam._id }), null);
            assert.equal(await Project.exists({ _id: emptyProject._id }), null);
        }
    );

    await t.test(
        "account deletion keeps shared data and removes only the departing owner's empty workspace",
        async () => {
            const departing = await registerAndLogin(context.app, {
                name: "Release deletion fixture",
                email: "release-deletion@example.test",
            });
            const api = withAuth(context.app, departing.token);
            const profile = expectStatus(
                await api.patch("/api/auth/me").send({ name: "Updated fixture" }),
                200,
                "update profile"
            );
            assert.equal(profile.name, "Updated fixture");
            const ownedTeam = await createTeam(context.app, departing, "Owned release team");
            const ownedProject = await createProject(
                context.app,
                departing,
                ownedTeam._id,
                "Owned release project"
            );
            const sharedTeam = await createTeam(context.app, departing, "Shared release team");
            const sharedProject = await createProject(
                context.app,
                departing,
                sharedTeam._id,
                "Shared release project"
            );
            await addTeamMember(context.app, departing, sharedTeam._id, users[1].email);

            const file = expectStatus(
                await api
                    .post("/api/files/upload")
                    .field("projectId", ownedProject._id)
                    .field("teamId", ownedTeam._id)
                    .attach("file", Buffer.from("const isolated = true;"), "owned.js"),
                201,
                "upload to single-owner project"
            ).file;

            const deleted = expectStatus(
                await api.delete("/api/auth/me").send({ currentPassword: departing.password }),
                200,
                "delete only isolated test account"
            );
            assert.equal(deleted.deletedProjects, 1);
            assert.equal(deleted.deletedTeams, 1);
            assert.equal(deleted.fileCleanupWarning, undefined);
            assert.equal(await File.exists({ _id: file._id }), null);
            assert.equal(await Project.exists({ _id: ownedProject._id }), null);
            await assert.rejects(fs.stat(path.join(context.uploadDirectory, file.fileName)), {
                code: "ENOENT",
            });
            assert.equal(
                String((await Team.findById(sharedTeam._id)).createdBy),
                users[1].user._id
            );
            assert.equal(
                String((await Project.findById(sharedProject._id)).createdBy),
                users[1].user._id
            );
            expectStatus(
                await api.get("/api/auth/me"),
                401,
                "deleted account cannot reuse its token"
            );
        }
    );

    await t.test(
        "Analytics scope uses an indexed plan in the isolated fixture",
        async (testCase) => {
            for (const model of [ReviewActivity, AIReviewHistory]) {
                const indexes = await model.collection.indexes();
                assert.ok(indexes.some(({ key }) => key.review === 1 && key.createdAt === 1));
            }
            const explain = await Review.find({
                project: new Types.ObjectId(project._id),
                team: { $in: [new Types.ObjectId(team._id), null] },
                createdAt: { $gte: new Date(Date.now() - 86400000) },
            })
                .hint({ project: 1, team: 1, createdAt: 1 })
                .explain("executionStats");
            assert.match(JSON.stringify(explain.queryPlanner.winningPlan), /IXSCAN/);
            assert.equal(explain.executionStats.nReturned, 1);
            testCase.diagnostic(
                "Scoped review query examined " +
                    explain.executionStats.totalDocsExamined +
                    " fixture document(s). The index hint was used to verify index coverage."
            );
        }
    );
});

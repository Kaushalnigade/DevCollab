const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const http = require("http");
const path = require("path");
const mongoose = require("mongoose");
const request = require("supertest");

const { createTestContext } = require("./support/testContext");
const { createApp } = require("../app");
const {
    assertIsolatedDatabaseConfig,
    connectIsolatedTestDatabase,
} = require("./support/testDatabase");
const {
    addTeamMember,
    createProject,
    createReview,
    createTeam,
    expectStatus,
    registerAndLogin,
    withAuth,
} = require("./support/fixtures");
const { startSocketTestServer } = require("./support/socketServer");
const { TEST_MARKER } = require("./support/testDatabase");
const File = require("../models/File");
const User = require("../models/User");

const waitForSocketEvent = (socket, eventName) =>
    new Promise((resolve, reject) => {
        const cleanup = () => {
            clearTimeout(timer);
            socket.off(eventName, onEvent);
            socket.off("connect_error", onConnectError);
            socket.off("disconnect", onDisconnect);
        };
        const onEvent = (...args) => {
            cleanup();
            resolve(args);
        };
        const onConnectError = (error) => {
            cleanup();
            reject(error);
        };
        const onDisconnect = (reason) => {
            cleanup();
            reject(new Error(`Disconnected before ${eventName}: ${reason}`));
        };
        const timer = setTimeout(() => {
            cleanup();
            reject(new Error(`Timed out waiting for ${eventName}`));
        }, 5000);

        socket.once(eventName, onEvent);
        socket.once("connect_error", onConnectError);
        socket.once("disconnect", onDisconnect);
    });

test(
    "isolated backend integration-test infrastructure smoke suite",
    { timeout: 240000 },
    async (t) => {
        const context = await createTestContext();
        t.after(() => context.close());

        await t.test(
            "IT-01 app initializes without dotenv, database connection, or port binding",
            () => {
                assert.equal(typeof context.app, "function");
                assert.equal(mongoose.connection.readyState, 0);
                assert.equal(context.appDidAttemptToListen, false);
                assert.equal(require.cache[require.resolve("dotenv")], undefined);
                assert.equal(require.cache[require.resolve("../server")], undefined);
                assert.equal(process.env[TEST_MARKER], "1");
            }
        );

        await t.test(
            "IT-02 temporary replica-set database connects and indexes initialize",
            async () => {
                const connection = await context.connectDatabase();
                assert.equal(connection.name, context.databaseName);
                assert.ok(context.databaseName.startsWith(context.expectedDatabasePrefix));
                assert.equal(connection.readyState, 1);
                assertIsolatedDatabaseConfig(context.databaseConfiguration);
                assert.ok(mongoose.model("User").schema.indexes().length > 0);
            }
        );

        let owner;
        let member;
        let outsider;
        let team;
        let project;
        let review;

        await t.test(
            "IT-03 synthetic users register and log in through actual API routes",
            async () => {
                const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
                owner = await registerAndLogin(context.app, {
                    name: "Test Resource Owner",
                    email: `owner-${suffix}@example.test`,
                });
                member = await registerAndLogin(context.app, {
                    name: "Test Authorized Member",
                    email: `member-${suffix}@example.test`,
                });
                outsider = await registerAndLogin(context.app, {
                    name: "Test Unauthorized Outsider",
                    email: `outsider-${suffix}@example.test`,
                });

                assert.ok(owner.token);
                assert.ok(member.token);
                assert.ok(outsider.token);
            }
        );

        await t.test(
            "IT-04 authenticated API request reaches protected profile route",
            async () => {
                const response = await withAuth(context.app, owner.token).get("/api/auth/me");
                expectStatus(response, 200, "authenticated profile request");
                assert.equal(response.body.email, owner.email);
            }
        );

        await t.test("IT-05 unauthenticated API request is rejected", async () => {
            const response = await request(context.app).get("/api/auth/me");
            expectStatus(response, 401, "unauthenticated profile request");
        });

        await t.test("IT-06 isolated MongoDB transaction commits", async () => {
            const session = await mongoose.startSession();
            const email = `commit-${Date.now()}@example.test`;
            try {
                await session.withTransaction(async () => {
                    await User.create(
                        [{ name: "Commit Fixture", email, password: "not-a-login" }],
                        { session }
                    );
                });
            } finally {
                await session.endSession();
            }
            assert.ok(await User.findOne({ email }));
        });

        await t.test("IT-07 isolated MongoDB transaction rolls back", async () => {
            const session = await mongoose.startSession();
            const email = `rollback-${Date.now()}@example.test`;
            try {
                await assert.rejects(
                    session.withTransaction(async () => {
                        await User.create(
                            [{ name: "Rollback Fixture", email, password: "not-a-login" }],
                            { session }
                        );
                        throw new Error("Intentional isolated rollback");
                    }),
                    /Intentional isolated rollback/
                );
            } finally {
                await session.endSession();
            }
            assert.equal(await User.findOne({ email }), null);
        });

        let uploadedFileId;
        let storedUploadPath;

        await t.test(
            "IT-08 actual upload, AI source read, and file deletion use isolated storage",
            async () => {
                team = await createTeam(context.app, owner, "Smoke Team");
                project = await createProject(context.app, owner, team._id, "Smoke Project");
                review = await createReview(context.app, owner, project._id, team._id);
                await addTeamMember(context.app, owner, team._id, member.email);

                const source = Buffer.from("const smokeTest = true;\n", "utf8");
                const upload = await withAuth(context.app, owner.token)
                    .post("/api/files/upload")
                    .field("projectId", project._id)
                    .field("teamId", team._id)
                    .field("clientUploadId", `smoke-${Date.now()}`)
                    .attach("file", source, "smoke.js");
                expectStatus(upload, 201, "actual API upload");
                uploadedFileId = upload.body.file._id;

                const storedFile = await File.findById(uploadedFileId).select("+fileUrl");
                assert.ok(storedFile);
                storedUploadPath = storedFile.fileUrl;
                const relativeUploadPath = path.relative(context.uploadDirectory, storedUploadPath);
                assert.ok(relativeUploadPath && !relativeUploadPath.startsWith(".."));
                assert.ok(fs.existsSync(storedUploadPath));
                assert.equal(
                    fs.existsSync(path.join(__dirname, "..", "uploads", storedFile.fileName)),
                    false
                );

                const download = await withAuth(context.app, owner.token).get(
                    `/api/files/download/${uploadedFileId}`
                );
                expectStatus(download, 200, "authorized API download");
                assert.match(download.text || download.body.toString("utf8"), /smokeTest/);
            }
        );

        await t.test(
            "IT-09 injected Gemini mock is used by the actual AI review route",
            async () => {
                const aiResponse = await withAuth(context.app, owner.token).post(
                    `/api/ai/files/${uploadedFileId}/reviews/${review._id}`
                );
                expectStatus(aiResponse, 200, "actual AI review route with injected mock");
                assert.equal(
                    aiResponse.body.review.aiReview.summary,
                    "The source is clear and no actionable issues were found."
                );
                assert.equal(context.aiReviewService.calls.length, 1);
                assert.match(context.aiReviewService.calls[0].code, /smokeTest/);
                assert.ok(await File.exists({ _id: uploadedFileId }));

                const productionAiService = require("../services/aiService");
                await assert.rejects(
                    productionAiService.reviewCode("must not leave the test process"),
                    /real Gemini client is disabled in integration test mode/i
                );

                const deletion = await withAuth(context.app, owner.token).delete(
                    `/api/files/${uploadedFileId}`
                );
                expectStatus(deletion, 200, "actual API file deletion");
                assert.equal(fs.existsSync(storedUploadPath), false);
                assert.equal(await File.exists({ _id: uploadedFileId }), null);
            }
        );

        await t.test(
            "IT-10 unsafe database settings are rejected before any connection attempt",
            async (subtest) => {
                let connectorCalls = 0;
                const noConnect = async () => {
                    connectorCalls += 1;
                    throw new Error("Connector must not be called for invalid configuration");
                };
                const valid = context.databaseConfiguration;
                const unsafeConfigs = [
                    { ...valid, marker: undefined },
                    { ...valid, uri: "mongodb+srv://example.invalid/private" },
                    { ...valid, uri: "mongodb://127.0.0.1:27017/ordinary_application_db" },
                    { ...valid, databaseName: "application", expectedDatabaseName: "application" },
                ];

                for (const [index, configuration] of unsafeConfigs.entries()) {
                    await subtest.test(`rejects unsafe configuration ${index + 1}`, async () => {
                        await assert.rejects(
                            connectIsolatedTestDatabase(configuration, noConnect),
                            /test mode marker|does not match|identity is invalid/i
                        );
                    });
                }
                assert.equal(connectorCalls, 0);
                assert.throws(() => createApp({}), /Integration test configuration is required/);
            }
        );

        let socketTestServer;
        await t.test(
            "IT-11 Socket.IO test support uses loopback and closes clients/server",
            async () => {
                socketTestServer = await startSocketTestServer(context.app);
                assert.match(socketTestServer.url, /^http:\/\/127\.0\.0\.1:\d+$/);
                const client = socketTestServer.createClient(owner.token);
                await waitForSocketEvent(client, "connect");
                assert.equal(client.connected, true);
                await socketTestServer.close();
                assert.equal(client.connected, false);
                socketTestServer = null;
            }
        );

        await t.test(
            "IT-12 test data cleanup is restricted to its generated database",
            async () => {
                assertIsolatedDatabaseConfig(context.databaseConfiguration);
                await context.clearDatabase();
                assert.equal(context.isDatabaseCleaned, true);
                assert.equal(await User.countDocuments(), 0);
                assert.equal(await File.countDocuments(), 0);
            }
        );

        await t.test(
            "IT-13 teardown closes MongoDB, replica set, and temporary upload storage",
            async () => {
                await context.close();
                assert.equal(context.isClosed, true);
                assert.equal(context.isTemporaryMongoStopped, true);
                assert.equal(context.isUploadDirectoryRemoved, true);
                assert.equal(mongoose.connection.readyState, 0);
            }
        );

        t.after(async () => {
            if (socketTestServer) await socketTestServer.close();
            await context.close();
        });
    }
);

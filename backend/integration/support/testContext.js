const crypto = require("crypto");
const fs = require("fs/promises");
const os = require("os");
const path = require("path");
const mongoose = require("mongoose");
const { createApp } = require("../../app");
const { createGeminiMock } = require("./geminiMock");
const {
    assertIsolatedDatabaseConfig,
    connectIsolatedTestDatabase,
    createTemporaryDatabase,
    DATABASE_PREFIX,
    TEST_MARKER,
} = require("./testDatabase");

const TEST_DIRECTORY_PREFIX = "devcollab-integration-";
const TEST_ENVIRONMENT_KEYS = [
    TEST_MARKER,
    "JWT_SECRET",
    "AI_REVIEW_MAX_FILE_SIZE_KB",
    "AI_REVIEW_MAX_LINES",
    "EMAIL_VERIFICATION_ENABLED",
    "ACCOUNT_MANAGEMENT_ENABLED",
];

const createTestContext = async () => {
    if (mongoose.connection.readyState !== 0) {
        throw new Error("Integration test process must start without a MongoDB connection");
    }

    const previousEnvironment = new Map(
        TEST_ENVIRONMENT_KEYS.map((key) => [key, process.env[key]])
    );
    process.env[TEST_MARKER] = "1";
    process.env.JWT_SECRET = crypto.randomBytes(32).toString("hex");
    process.env.AI_REVIEW_MAX_FILE_SIZE_KB = "50";
    process.env.AI_REVIEW_MAX_LINES = "400";
    process.env.EMAIL_VERIFICATION_ENABLED = "false";
    process.env.ACCOUNT_MANAGEMENT_ENABLED = "false";

    const restoreEnvironment = () => {
        for (const [key, previousValue] of previousEnvironment) {
            if (previousValue === undefined) delete process.env[key];
            else process.env[key] = previousValue;
        }
    };

    let temporaryDirectory;
    try {
        temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), TEST_DIRECTORY_PREFIX));
        await fs.mkdir(path.join(temporaryDirectory, "uploads"), { recursive: true });
    } catch (error) {
        restoreEnvironment();
        throw error;
    }
    const uploadDirectory = path.join(temporaryDirectory, "uploads");
    const aiReviewService = createGeminiMock();
    const allowedOrigins = ["http://127.0.0.1"];
    let temporaryMongo;
    let databaseConfiguration;
    let databaseConnected = false;
    let databaseCleaned = false;
    let temporaryMongoStopped = false;
    let closed = false;

    const context = {
        app: null,
        allowedOrigins,
        aiReviewService,
        uploadDirectory,
        temporaryDirectory,
        async connectDatabase() {
            temporaryMongo = await createTemporaryDatabase();
            const expectedUri = temporaryMongo.temporaryInstance.getUri(
                temporaryMongo.databaseName
            );
            databaseConfiguration = {
                marker: process.env[TEST_MARKER],
                uri: temporaryMongo.uri,
                expectedUri,
                databaseName: temporaryMongo.databaseName,
                expectedDatabaseName: temporaryMongo.databaseName,
                temporaryInstance: temporaryMongo.temporaryInstance,
            };
            assertIsolatedDatabaseConfig(databaseConfiguration);
            await connectIsolatedTestDatabase(databaseConfiguration);
            databaseConnected = true;

            const modelInitializers = mongoose
                .modelNames()
                .map((modelName) => mongoose.model(modelName).init());
            await Promise.all(modelInitializers);
            // Only the harness-owned temporary database receives these indexes.
            for (const name of [
                "OtpVerificationSession",
                "OtpRegistrationCredential",
                "OtpRateLimit",
            ]) {
                if (mongoose.modelNames().includes(name)) {
                    const model = mongoose.model(name);
                    await model.createCollection().catch((error) => {
                        if (error.code !== 48) throw error;
                    });
                    await model.createIndexes();
                }
            }
            return mongoose.connection;
        },
        async clearDatabase() {
            if (!databaseConnected || !databaseConfiguration) {
                throw new Error("Cannot clean a database that this test harness did not connect");
            }
            assertIsolatedDatabaseConfig(databaseConfiguration);
            const expectedAddress = new URL(databaseConfiguration.uri);
            if (
                mongoose.connection.name !== databaseConfiguration.databaseName ||
                !new Set(["127.0.0.1", "localhost", "::1"]).has(mongoose.connection.host) ||
                mongoose.connection.port !== Number(expectedAddress.port)
            ) {
                throw new Error("Refusing cleanup: connected database identity changed");
            }
            await mongoose.connection.dropDatabase();
            databaseCleaned = true;
        },
        async close() {
            if (closed) return;
            let cleanupError;

            try {
                if (databaseConnected && !databaseCleaned) await context.clearDatabase();
            } catch (error) {
                cleanupError = error;
            }
            try {
                if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
            } catch (error) {
                cleanupError ||= error;
            }
            try {
                if (temporaryMongo?.temporaryInstance) {
                    await temporaryMongo.temporaryInstance.stop();
                    temporaryMongoStopped = true;
                }
            } catch (error) {
                cleanupError ||= error;
            }
            try {
                const root = path.resolve(temporaryDirectory);
                const tempRoot = path.resolve(os.tmpdir());
                const relative = path.relative(tempRoot, root);
                const info = await fs.lstat(root).catch((error) => {
                    if (error.code === "ENOENT") return null;
                    throw error;
                });
                if (info) {
                    if (
                        info.isSymbolicLink() ||
                        !info.isDirectory() ||
                        relative.startsWith("..") ||
                        path.isAbsolute(relative) ||
                        !path.basename(root).startsWith(TEST_DIRECTORY_PREFIX)
                    ) {
                        throw new Error(
                            "Refusing cleanup: temporary upload directory identity is invalid"
                        );
                    }
                    await fs.rm(root, { recursive: true, force: false });
                }
            } catch (error) {
                cleanupError ||= error;
            }
            restoreEnvironment();
            closed = true;
            if (cleanupError) throw cleanupError;
        },
        get databaseName() {
            return databaseConfiguration?.databaseName;
        },
        get expectedDatabasePrefix() {
            return DATABASE_PREFIX;
        },
        get isDatabaseCleaned() {
            return databaseCleaned;
        },
        get isClosed() {
            return closed;
        },
        get isUploadDirectoryRemoved() {
            return !require("fs").existsSync(temporaryDirectory);
        },
        get isTemporaryMongoStopped() {
            return temporaryMongoStopped;
        },
        get databaseConfiguration() {
            return databaseConfiguration;
        },
    };

    try {
        const http = require("http");
        const originalListen = http.Server.prototype.listen;
        let listenAttempted = false;
        http.Server.prototype.listen = function (...args) {
            listenAttempted = true;
            throw new Error("App factory must not bind a network port");
        };
        try {
            context.app = createApp({
                testConfig: {
                    uploadDirectory,
                    aiReviewService,
                    notifyProjectMembers: async () => [],
                    emitToReview: async () => {},
                    allowedOrigins,
                },
            });
        } finally {
            http.Server.prototype.listen = originalListen;
        }
        context.appDidAttemptToListen = listenAttempted;
        return context;
    } catch (error) {
        restoreEnvironment();
        const root = path.resolve(temporaryDirectory);
        const tempRoot = path.resolve(os.tmpdir());
        const relative = path.relative(tempRoot, root);
        if (
            path.basename(root).startsWith(TEST_DIRECTORY_PREFIX) &&
            !relative.startsWith("..") &&
            !path.isAbsolute(relative)
        ) {
            await fs.rm(root, { recursive: true, force: false });
        }
        throw error;
    }
};

module.exports = { createTestContext };

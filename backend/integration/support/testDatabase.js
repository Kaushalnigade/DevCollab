const crypto = require("crypto");
const mongoose = require("mongoose");
const { MongoMemoryReplSet } = require("mongodb-memory-server");

const TEST_MARKER = "DEVCOLLAB_TEST_MODE";
const DATABASE_PREFIX = "devcollab_test_";

const assertIsolatedDatabaseConfig = ({
    marker,
    uri,
    expectedUri,
    databaseName,
    expectedDatabaseName,
    temporaryInstance,
}) => {
    if (marker !== "1") {
        throw new Error("Explicit DevCollab test mode marker is required");
    }
    if (!temporaryInstance || typeof temporaryInstance.getUri !== "function") {
        throw new Error("A harness-owned temporary MongoDB instance is required");
    }
    if (
        typeof databaseName !== "string" ||
        !databaseName.startsWith(DATABASE_PREFIX) ||
        databaseName !== expectedDatabaseName
    ) {
        throw new Error("Test database identity is invalid");
    }

    const generatedUri = temporaryInstance.getUri(databaseName);
    if (uri !== expectedUri || uri !== generatedUri) {
        throw new Error("Database URI does not match the temporary MongoDB instance");
    }

    let parsed;
    try {
        parsed = new URL(uri);
    } catch {
        throw new Error("Test database URI is invalid");
    }
    if (!new Set(["127.0.0.1", "localhost", "::1"]).has(parsed.hostname)) {
        throw new Error("Test database host must be loopback");
    }
    if (decodeURIComponent(parsed.pathname.slice(1)) !== databaseName) {
        throw new Error("Test database name does not match the generated identity");
    }

    return true;
};

const connectIsolatedTestDatabase = async (
    configuration,
    connector = (uri, options) => mongoose.connect(uri, options)
) => {
    assertIsolatedDatabaseConfig(configuration);
    if (mongoose.connection.readyState !== 0) {
        throw new Error("Mongoose must be disconnected before isolated test setup");
    }

    await connector(configuration.uri, { serverSelectionTimeoutMS: 10000 });
    const expectedAddress = new URL(configuration.uri);
    if (
        mongoose.connection.name !== configuration.databaseName ||
        !new Set(["127.0.0.1", "localhost", "::1"]).has(mongoose.connection.host) ||
        mongoose.connection.port !== Number(expectedAddress.port)
    ) {
        await mongoose.disconnect();
        throw new Error("Connected MongoDB identity does not match the test database");
    }
    return mongoose.connection;
};

const createTemporaryDatabase = async () => {
    const databaseName = DATABASE_PREFIX + crypto.randomUUID().replaceAll("-", "");
    const temporaryInstance = await MongoMemoryReplSet.create({
        replSet: { count: 1, storageEngine: "wiredTiger" },
        instanceOpts: [{ ip: "127.0.0.1" }],
    });
    try {
        const uri = temporaryInstance.getUri(databaseName);
        return { temporaryInstance, databaseName, uri };
    } catch (error) {
        await temporaryInstance.stop();
        throw error;
    }
};

module.exports = {
    DATABASE_PREFIX,
    TEST_MARKER,
    assertIsolatedDatabaseConfig,
    connectIsolatedTestDatabase,
    createTemporaryDatabase,
};

const mongoose = require("mongoose");
const { readOtpConfig } = require("./otp");
const { isEmailVerificationEnabled, isAccountManagementEnabled } = require("./emailVerification");
const { validateEmailConfiguration } = require("../services/emailService");
const Session = require("../models/OtpVerificationSession");
const Credential = require("../models/OtpRegistrationCredential");
const RateLimit = require("../models/OtpRateLimit");
const User = require("../models/User");

const hasIndex = (indexes, key, options = {}) =>
    indexes.some(
        (index) =>
            JSON.stringify(index.key) === JSON.stringify(key) &&
            !index.partialFilterExpression &&
            !index.sparse &&
            (!index.collation || index.collation.locale === "simple") &&
            Object.entries(options).every(([name, value]) => index[name] === value)
    );

const verifyIndexes = async (connection, model, expected) => {
    const name = model.collection.name;
    let indexes;
    try {
        indexes = await connection.db.collection(name).listIndexes().toArray();
    } catch (error) {
        if (error.code !== 26) throw error;
        throw new Error("Required authentication collection is missing: " + name);
    }
    if (!expected.every(([key, options]) => hasIndex(indexes, key, options))) {
        throw new Error("Required OTP database indexes are missing or incompatible: " + name);
    }
};

const userEmailIndex = [[{ email: 1 }, { unique: true }]];
const verifyUserEmailIndex = (connection = mongoose.connection) =>
    verifyIndexes(connection, User, userEmailIndex);

const verifyOtpDatabaseReadiness = async (
    connection = mongoose.connection,
    { accountManagement = false, verifyUserIndex = accountManagement } = {}
) => {
    if (connection.readyState !== 1 || !connection.db)
        throw new Error("OTP database is unavailable.");
    const hello = await connection.db.admin().command({ hello: 1 });
    const sharded = hello.msg === "isdbgrid";
    if (
        (!hello.setName && !sharded) ||
        !hello.logicalSessionTimeoutMinutes ||
        !hello.isWritablePrimary ||
        hello.maxWireVersion < (sharded ? 8 : 7)
    ) {
        throw new Error("OTP requires MongoDB transaction support.");
    }
    const requirements = [
        [
            Session,
            [[{ email: 1, purpose: 1, status: 1 }], [{ expiresAt: 1 }, { expireAfterSeconds: 0 }]],
        ],
        [
            Credential,
            [
                [{ digest: 1 }, { unique: true }],
                [{ verificationSessionId: 1 }, { unique: true }],
                [{ expiresAt: 1 }, { expireAfterSeconds: 0 }],
            ],
        ],
        [RateLimit, [[{ expiresAt: 1 }, { expireAfterSeconds: 0 }]]],
    ];
    if (accountManagement) {
        requirements[0][1].push([{ userId: 1, status: 1 }]);
    }
    if (verifyUserIndex) requirements.push([User, userEmailIndex]);
    for (const [model, expected] of requirements) {
        await verifyIndexes(connection, model, expected);
    }
    // A read-only transaction checks that the server can start and commit a session.
    const session = await connection.startSession();
    try {
        await session.withTransaction(
            async () => {
                for (const [model] of requirements) {
                    await connection.db
                        .collection(model.collection.name)
                        .findOne(
                            { _id: "__otp_readiness_probe__" },
                            { session, projection: { _id: 1 } }
                        );
                }
            },
            { readConcern: { level: "snapshot" } }
        );
    } finally {
        await session.endSession();
    }
};

const validateEmailVerificationConfiguration = () => {
    const accountManagement = isAccountManagementEnabled();
    const enabled = isEmailVerificationEnabled();
    if (!enabled) return { enabled, accountManagement };
    if (
        typeof process.env.JWT_SECRET !== "string" ||
        Buffer.byteLength(process.env.JWT_SECRET) < 32
    ) {
        throw new Error("Email verification requires a JWT signing secret of at least 32 bytes.");
    }
    readOtpConfig();
    validateEmailConfiguration();
    return { enabled, accountManagement };
};

const verifyEmailVerificationReadiness = async () => {
    const { enabled, accountManagement } = validateEmailVerificationConfiguration();
    if (enabled) {
        await verifyOtpDatabaseReadiness(mongoose.connection, {
            accountManagement,
            verifyUserIndex: true,
        });
    }
};

module.exports = {
    validateEmailVerificationConfiguration,
    verifyEmailVerificationReadiness,
    verifyOtpDatabaseReadiness,
    verifyUserEmailIndex,
};

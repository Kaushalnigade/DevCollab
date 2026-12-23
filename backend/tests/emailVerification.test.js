const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const { isEmailVerificationEnabled } = require("../config/emailVerification");
const { verifyOtpDatabaseReadiness, verifyUserEmailIndex } = require("../config/otpReadiness");
const { issueAccessToken, verifyAccessToken, isAuthorizedUser } = require("../services/authTokens");

test("email verification is disabled by default and rejects ambiguous settings", () => {
    assert.equal(isEmailVerificationEnabled({}), false);
    assert.equal(isEmailVerificationEnabled({ EMAIL_VERIFICATION_ENABLED: "true" }), true);
    assert.equal(isEmailVerificationEnabled({ EMAIL_VERIFICATION_ENABLED: "false" }), false);
    assert.throws(() => isEmailVerificationEnabled({ EMAIL_VERIFICATION_ENABLED: "yes" }));
});

test("readiness requires a full unique user email index", async () => {
    const connectionWith = (index) => ({
        db: { collection: () => ({ listIndexes: () => ({ toArray: async () => [index] }) }) },
    });
    const basic = { key: { email: 1 }, unique: true };
    await verifyUserEmailIndex(connectionWith(basic));
    for (const modifier of [
        { unique: false },
        { sparse: true },
        { partialFilterExpression: { emailVerifiedAt: { $exists: true } } },
        { collation: { locale: "en" } },
    ]) {
        await assert.rejects(
            verifyUserEmailIndex(connectionWith({ ...basic, ...modifier })),
            /incompatible: users/
        );
    }
});

test("access tokens require verification and current versions when enabled", () => {
    // Node's test runner isolates this file in its own process.
    process.env.JWT_SECRET = "synthetic-test-signing-secret-at-least-32-bytes";
    process.env.EMAIL_VERIFICATION_ENABLED = "false";
    const user = { _id: "0123456789abcdef01234567", tokenVersion: 0, emailVerifiedAt: null };
    const before = issueAccessToken(user);
    const claims = verifyAccessToken(before);
    assert.equal(isAuthorizedUser(user, claims), true);
    process.env.EMAIL_VERIFICATION_ENABLED = "true";
    assert.equal(isAuthorizedUser(user, claims), false);
    user.emailVerifiedAt = new Date();
    user.tokenVersion = 1;
    assert.equal(isAuthorizedUser(user, claims), false);
    const current = verifyAccessToken(issueAccessToken(user));
    assert.equal(isAuthorizedUser(user, current), true);
    user.tokenVersion += 1;
    assert.equal(isAuthorizedUser(user, current), false);
    assert.throws(() => verifyAccessToken(jwt.sign({ id: user._id }, process.env.JWT_SECRET)));
    assert.throws(() =>
        verifyAccessToken(jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: -1 }))
    );
    assert.throws(() =>
        verifyAccessToken(
            jwt.sign({ id: user._id, kind: "registration" }, process.env.JWT_SECRET, {
                expiresIn: "1h",
            })
        )
    );
});

test("OTP readiness rejects standalone databases and missing indexes", async () => {
    const connection = (hello) => ({
        readyState: 1,
        db: {
            admin: () => ({ command: async () => hello }),
            collection: () => ({ listIndexes: () => ({ toArray: async () => [] }) }),
        },
    });
    await assert.rejects(
        verifyOtpDatabaseReadiness(
            connection({
                isWritablePrimary: true,
                logicalSessionTimeoutMinutes: 30,
                maxWireVersion: 25,
            })
        ),
        /transaction support/
    );
    await assert.rejects(
        verifyOtpDatabaseReadiness(
            connection({
                setName: "test",
                isWritablePrimary: true,
                logicalSessionTimeoutMinutes: 30,
                maxWireVersion: 25,
            })
        ),
        /indexes are missing/
    );
    await assert.rejects(verifyOtpDatabaseReadiness({ readyState: 0 }), /unavailable/);
});

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const { readOtpConfig } = require("../config/otp");
const {
    normalizeEmail,
    generateOtp,
    isOtp,
    otpDigest,
    matchesDigest,
    generateCredential,
    credentialDigest,
    isCredential,
    normalizeIp,
} = require("../services/otpSecurity");
const { sendOtpEmail, sendAccountSecurityEmail } = require("../services/otpEmailService");
const { isAccountManagementEnabled } = require("../config/emailVerification");
const Session = require("../models/OtpVerificationSession");
const Credential = require("../models/OtpRegistrationCredential");
const RateLimit = require("../models/OtpRateLimit");

const secret = "synthetic-test-secret-with-at-least-32-bytes";

test("account management is opt-in and requires verified email enforcement", () => {
    assert.equal(isAccountManagementEnabled({ EMAIL_VERIFICATION_ENABLED: "true" }), false);
    assert.throws(
        () => isAccountManagementEnabled({ ACCOUNT_MANAGEMENT_ENABLED: "true" }),
        /requires email verification/
    );
    assert.throws(
        () => isAccountManagementEnabled({ ACCOUNT_MANAGEMENT_ENABLED: "yes" }),
        /must be true or false/
    );
    assert.equal(
        isAccountManagementEnabled({
            EMAIL_VERIFICATION_ENABLED: "true",
            ACCOUNT_MANAGEMENT_ENABLED: "true",
        }),
        true
    );
});

test("account OTP templates identify the action and include code expiry in text and HTML", async () => {
    for (const [purpose, label] of [
        ["password-recovery", "password reset"],
        ["email-change", "email change"],
    ]) {
        await sendOtpEmail(
            { email: "recipient@example.test", otp: "001234", validityMinutes: 10, purpose },
            async (message) => {
                assert.equal(message.to, "recipient@example.test");
                assert.ok(message.subject.includes(label));
                for (const content of [message.text, message.html]) {
                    assert.match(content, /001234/);
                    assert.match(content, /10 minutes/);
                }
            }
        );
    }
});

test("security notices explain session revocation and contain no verification secrets", async () => {
    for (const purpose of ["password-recovery", "email-change"]) {
        await sendAccountSecurityEmail(
            { email: "previous@example.test", purpose },
            async (message) => {
                assert.equal(message.to, "previous@example.test");
                assert.match(message.subject, /DevCollab/);
                for (const content of [message.text, message.html]) {
                    assert.match(content, /sessions were signed out/);
                    assert.match(content, /If you did not make this change/);
                    assert.doesNotMatch(content, /\d{6}|previous@example\.test/);
                }
            }
        );
    }
});

test("OTP configuration has safe defaults and rejects missing or invalid settings", () => {
    const config = readOtpConfig({ OTP_HMAC_SECRET: secret });
    assert.equal(config.validityMinutes, 10);
    assert.equal(config.sessionMinutes, 30);
    assert.equal(config.credentialMinutes, 5);
    assert.equal(config.maxAttempts, 5);
    assert.equal(config.maxResends, 3);
    assert.equal(config.sessionsPerEmail, 3);
    assert.equal(config.sessionsPerIp, 10);
    assert.equal(config.sendBudgetPerDay, 100);
    for (const env of [
        {},
        { OTP_HMAC_SECRET: "short" },
        { OTP_HMAC_SECRET: secret, OTP_MAX_ATTEMPTS: "0" },
        { OTP_HMAC_SECRET: secret, OTP_SESSION_MINUTES: "not-a-number" },
        { OTP_HMAC_SECRET: secret, OTP_CREDENTIAL_MINUTES: "31" },
        { OTP_HMAC_SECRET: secret, OTP_RESEND_COOLDOWN_SECONDS: "901" },
    ]) {
        assert.throws(() => readOtpConfig(env), { code: "OTP_CONFIGURATION_INVALID" });
    }
    assert.equal(readOtpConfig({ OTP_HMAC_SECRET: secret, OTP_MAX_ATTEMPTS: "7" }).maxAttempts, 7);
});

test("email and OTP inputs are normalized or rejected", () => {
    assert.equal(normalizeEmail("  Person@Example.Test  "), "person@example.test");
    for (const value of [
        null,
        {},
        "bad",
        "a@example.test\nBcc: b@example.test",
        "a b@example.test",
    ]) {
        assert.equal(normalizeEmail(value), null);
    }
    assert.equal(
        generateOtp(() => 0),
        "000000"
    );
    assert.equal(
        generateOtp(() => 42),
        "000042"
    );
    assert.equal(
        generateOtp(() => 999999),
        "999999"
    );
    for (let index = 0; index < 100; index += 1) assert.match(generateOtp(), /^\d{6}$/);
    for (const value of [123456, "12345", "1234567", " 123456", "12a456"])
        assert.equal(isOtp(value), false);
    assert.equal(isOtp("000042"), true);
});

test("rate-limit IP keys canonicalize IPv6 and IPv4-mapped addresses", () => {
    assert.equal(normalizeIp("2001:0db8:0:0:0:0:0:1"), "2001:db8::1");
    assert.equal(normalizeIp("::ffff:192.0.2.1"), "192.0.2.1");
    assert.equal(normalizeIp("192.0.2.1"), "192.0.2.1");
    assert.equal(normalizeIp("not-an-ip"), null);
});

test("OTP and registration credential digests are bound and compared safely", () => {
    const digest = otpDigest(secret, "session-one", "registration", "000042");
    assert.match(digest, /^[a-f0-9]{64}$/);
    assert.equal(
        matchesDigest(digest, otpDigest(secret, "session-one", "registration", "000042")),
        true
    );
    assert.equal(
        matchesDigest(digest, otpDigest(secret, "session-two", "registration", "000042")),
        false
    );
    assert.equal(
        matchesDigest(digest, otpDigest(secret, "session-one", "email-change", "000042")),
        false
    );
    assert.equal(matchesDigest(digest, "bad"), false);
    const credential = generateCredential();
    assert.equal(isCredential(credential), true);
    assert.equal(Buffer.from(credential, "base64url").length, 32);
    assert.equal(
        credentialDigest(credential),
        crypto.createHash("sha256").update(credential).digest("hex")
    );
    assert.notEqual(credentialDigest(credential), credential);
});

test("OTP models define lookup, uniqueness and TTL indexes", () => {
    for (const model of [Session, Credential, RateLimit]) {
        assert.ok(
            model.schema
                .indexes()
                .some(
                    ([fields, options]) =>
                        fields.expiresAt === 1 && options.expireAfterSeconds === 0
                )
        );
    }
    assert.ok(
        Session.schema.indexes().some(([fields]) => fields.email === 1 && fields.purpose === 1)
    );
    assert.ok(
        Credential.schema
            .indexes()
            .some(([fields, options]) => fields.digest === 1 && options.unique)
    );
    assert.ok(
        Credential.schema
            .indexes()
            .some(([fields, options]) => fields.verificationSessionId === 1 && options.unique)
    );
});

test("OTP email uses the injected delivery service and propagates failure", async () => {
    let message;
    await sendOtpEmail(
        { email: "person@example.test", otp: "000042", validityMinutes: 10 },
        async (value) => {
            message = value;
        }
    );
    assert.equal(message.to, "person@example.test");
    assert.ok(message.text.includes("000042"));
    assert.ok(message.html.includes("000042"));
    assert.ok(message.text.includes("10 minutes"));
    await assert.rejects(
        sendOtpEmail(
            { email: "person@example.test", otp: "000042", validityMinutes: 10 },
            async () => {
                throw new Error("mock failure");
            }
        ),
        /mock failure/
    );
});

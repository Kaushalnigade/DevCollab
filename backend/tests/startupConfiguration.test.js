const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const test = require("node:test");

const configuration = (overrides = {}) => {
    const child = spawnSync(
        process.execPath,
        [
            "-e",
            'require("./server").readStartupConfiguration().then(({ email }) => console.log(JSON.stringify(email))).catch(({code, message}) => { console.log(JSON.stringify({code, message})); process.exitCode = 1; });',
        ],
        {
            cwd: path.join(__dirname, ".."),
            env: {
                SystemRoot: process.env.SystemRoot,
                JWT_SECRET: "synthetic-startup-fixture-secret-at-least-32-bytes",
                MONGODB_URI: "mongodb://127.0.0.1:27099/synthetic_startup",
                ACCOUNT_MANAGEMENT_ENABLED: "false",
                EMAIL_VERIFICATION_ENABLED: "false",
                ...overrides,
            },
            encoding: "utf8",
        }
    );
    assert.equal(child.stderr, "");
    return { status: child.status, ...JSON.parse(child.stdout) };
};

test("legacy startup accepts disabled verification without SMTP or an OTP key", () => {
    assert.deepEqual(configuration(), { status: 0, enabled: false, accountManagement: false });
});

test("startup reports specific safe configuration stages before attempting a database connection", () => {
    for (const [overrides, code] of [
        [{ JWT_SECRET: "synthetic-short-marker" }, "AUTH_CONFIG"],
        [{ PORT: "synthetic-invalid-port-marker" }, "HTTP_CONFIG"],
        [{ MONGODB_URI: "synthetic-invalid-uri-marker" }, "DB_CONFIG"],
        [{ ACCOUNT_MANAGEMENT_ENABLED: "true" }, "EMAIL_CONFIG"],
        [{ EMAIL_VERIFICATION_ENABLED: "true" }, "EMAIL_CONFIG"],
    ]) {
        const result = configuration(overrides);
        assert.equal(result.status, 1);
        assert.equal(result.code, code);
        assert.doesNotMatch(result.message, /synthetic|mongodb:\/\//);
    }
});

test("enabled startup accepts valid synthetic OTP and SMTP configuration", () => {
    assert.deepEqual(
        configuration({
            EMAIL_VERIFICATION_ENABLED: "true",
            ACCOUNT_MANAGEMENT_ENABLED: "true",
            OTP_HMAC_SECRET: "synthetic-startup-otp-secret-at-least-32-bytes",
            SMTP_HOST: "smtp.gmail.com",
            SMTP_PORT: "587",
            SMTP_USER: "fixture@example.test",
            SMTP_FROM: "fixture@example.test",
            SMTP_APP_PASSWORD: "a1b2c3d4e5f6g7h8",
        }),
        { status: 0, enabled: true, accountManagement: true }
    );
});

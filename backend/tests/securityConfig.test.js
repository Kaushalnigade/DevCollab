const assert = require("node:assert/strict");
const test = require("node:test");
const { readSecurityConfig, socketOptions } = require("../config/security");
const { readLoginLimits } = require("../services/loginRateLimit");
const { getJwtSecret, readJwtSettings } = require("../services/authTokens");

test("network security configuration accepts exact origins and proxy addresses", () => {
    const local = readSecurityConfig({});
    assert.deepEqual(local.proxies, []);
    assert.equal(local.hsts, false);
    const deployed = readSecurityConfig({
        CLIENT_ORIGINS: "https://example.test,http://127.0.0.1:5174",
        TRUSTED_PROXY_IPS: "127.0.0.1,::1",
        HTTPS_HSTS_ENABLED: "true",
    });
    assert.deepEqual(deployed.proxies, ["127.0.0.1", "::1"]);
    const { allowRequest } = socketOptions(deployed);
    for (const [origin, accepted] of [
        [undefined, true],
        ["https://example.test", true],
        ["https://other.example.test", false],
    ]) {
        allowRequest({ headers: { origin } }, (error, allowed) => {
            assert.equal(error, null);
            assert.equal(allowed, accepted);
        });
    }
    assert.throws(() => readSecurityConfig({ CLIENT_ORIGINS: "*" }));
    assert.throws(() => readSecurityConfig({ TRUSTED_PROXY_IPS: "true" }));
    assert.throws(() => readSecurityConfig({ SOCKET_MAX_BUFFER_BYTES: "0" }));
});

test("rate-limit defaults and JWT rollout settings fail closed on invalid configuration", () => {
    assert.deepEqual(readLoginLimits({}), { windowMs: 900000, account: 5, ip: 30, global: 10000 });
    assert.throws(() => readLoginLimits({ LOGIN_MAX_IP_ATTEMPTS: "0" }));
    assert.throws(() => readLoginLimits({ LOGIN_WINDOW_MINUTES: "99" }));
    assert.equal(readJwtSettings({ JWT_ACCEPT_LEGACY: "false" }).acceptLegacy, false);
    assert.throws(() => readJwtSettings({ JWT_ACCEPT_LEGACY: "1" }));
    assert.throws(() => getJwtSecret({ JWT_SECRET: "short" }));
    assert.throws(() => getJwtSecret({ JWT_SECRET: "your_jwt_secret_placeholder_do_not_use" }));
});

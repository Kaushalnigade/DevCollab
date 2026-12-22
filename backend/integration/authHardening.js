const assert = require("node:assert/strict");
const test = require("node:test");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const request = require("supertest");
const { createTestContext } = require("./support/testContext");
const User = require("../models/User");
const LoginRateLimit = require("../models/LoginRateLimit");
const { createLoginLimiter, readLoginLimits } = require("../services/loginRateLimit");
const { issueAccessToken } = require("../services/authTokens");

test("authentication hardening against an isolated database", { timeout: 120000 }, async (t) => {
    const context = await createTestContext();
    t.after(() => context.close());
    await context.connectDatabase();
    const app = context.app;
    const month = 30 * 24 * 3600 * 1000;
    // Place the first window safely in the future so the live TTL monitor cannot remove fixtures.
    let time = Date.now() + month;
    const base = readLoginLimits({});
    const email = "security-fixture@example.test";
    const password = "synthetic-password-only";
    const user = await User.create({
        name: "Security fixture",
        email,
        password: await bcrypt.hash(password, 10),
    });
    const login = (overrides = {}) =>
        request(app)
            .post("/api/auth/login")
            .set("X-Forwarded-For", "192.0.2.25")
            .send({ email, password, ...overrides });
    const profile = (token) =>
        request(app)
            .get("/api/auth/me")
            .set("Authorization", "Bearer " + token);
    const setLimits = (overrides) => {
        time += base.windowMs;
        const limiter = createLoginLimiter({
            now: () => time,
            configuration: () => ({ ...base, ...overrides }),
        });
        app.locals.loginLimiter = limiter;
        return limiter;
    };

    await t.test(
        "account limits are shared across IPs and concurrent requests reopen after the window",
        async () => {
            const limit = setLimits({ account: 2 });
            const reserved = await Promise.all([
                limit({ email, ip: "192.0.2.1" }),
                limit({ email, ip: "192.0.2.2" }),
                limit({ email, ip: "192.0.2.3" }),
            ]);
            assert.equal(reserved.filter((entry) => entry.releaseAccount).length, 2);
            const response = await login({ email: email.toUpperCase() });
            assert.equal(response.status, 429);
            assert.ok(Number(response.headers["retry-after"]) > 0);
            time += base.windowMs;
            assert.equal((await login()).status, 200);
        }
    );

    await t.test(
        "known and unknown accounts get the same password errors and account limit",
        async () => {
            setLimits({ account: 1 });
            const known = await login({ password: "incorrect" });
            const unknown = await login({ email: "unknown@example.test", password: "incorrect" });
            assert.equal(known.status, 400);
            assert.deepEqual(known.body, unknown.body);
            assert.equal((await login()).status, 429);
            const response = await login({ email: "unknown@example.test" });
            assert.equal(response.status, 429);
            assert.deepEqual(response.body, (await login()).body);
        }
    );

    await t.test(
        "success releases its account slot while the socket IP budget persists",
        async () => {
            setLimits({ account: 1, ip: 2 });
            assert.equal((await login()).status, 200);
            assert.equal((await login()).status, 200);
            const response = await request(app)
                .post("/api/auth/login")
                .set("X-Forwarded-For", "192.0.2.100")
                .send({ email: "separate@example.test", password });
            assert.equal(response.status, 429);
        }
    );

    await t.test(
        "global admission bounds new counter records and indexes expire them",
        async () => {
            const limit = setLimits({ global: 2 });
            const before = await LoginRateLimit.countDocuments();
            const admissions = await Promise.all(
                Array.from({ length: 8 }, (_, i) =>
                    limit({ email: "synthetic-" + i + "@example.test", ip: "192.0.2." + (i + 1) })
                )
            );
            assert.equal(admissions.filter((entry) => entry.releaseAccount).length, 2);
            assert.equal((await LoginRateLimit.countDocuments()) - before, 5);
            const indexes = await LoginRateLimit.collection.indexes();
            assert.ok(
                indexes.some((index) => index.key.expiresAt === 1 && index.expireAfterSeconds === 0)
            );
            assert.equal(await LoginRateLimit.countDocuments({ expiresAt: { $exists: false } }), 0);
        }
    );

    await t.test(
        "JWT scope, algorithm, expiry, version and serialization are checked",
        async () => {
            const valid = issueAccessToken(user);
            const response = await profile(valid);
            assert.equal(response.status, 200);
            assert.equal(Object.hasOwn(response.body, "password"), false);
            assert.equal(Object.hasOwn(response.body, "tokenVersion"), false);
            const scope = { id: user._id.toString(), kind: "access", ver: 0, verified: false };
            const opts = { expiresIn: 3600, issuer: "devcollab", audience: "devcollab-web" };
            for (const inadmissible of [
                jwt.sign(scope, null, { ...opts, algorithm: "none" }),
                jwt.sign(scope, process.env.JWT_SECRET, { ...opts, algorithm: "HS384" }),
                jwt.sign(scope, process.env.JWT_SECRET, { ...opts, audience: "other-service" }),
                jwt.sign({ ...scope, verified: "yes" }, process.env.JWT_SECRET, opts),
                jwt.sign(scope, process.env.JWT_SECRET, { ...opts, expiresIn: -1 }),
            ]) {
                assert.equal((await profile(inadmissible)).status, 401);
            }
            await User.updateOne({ _id: user._id }, { $inc: { tokenVersion: 1 } });
            assert.equal((await profile(valid)).status, 401);
            assert.equal(
                Object.hasOwn((await User.findById(user._id)).toObject(), "password"),
                false
            );
        }
    );

    await t.test("HTTP limits, parser errors, headers and CORS are consistent", async () => {
        const origin = "http://127.0.0.1";
        const preflight = await request(app)
            .options("/api/auth/login")
            .set("Origin", origin)
            .set("Access-Control-Request-Method", "POST")
            .set("Access-Control-Request-Headers", "content-type");
        assert.equal(preflight.status, 204);
        assert.equal(preflight.headers["access-control-allow-origin"], origin);
        assert.ok(preflight.headers["access-control-expose-headers"].includes("Retry-After"));
        assert.equal(
            (await request(app).get("/").set("Origin", "https://untrusted.example.test")).status,
            403
        );
        const malformed = await request(app)
            .post("/api/auth/login")
            .set("Content-Type", "application/json")
            .send("{");
        assert.equal(malformed.status, 400);
        assert.deepEqual(malformed.body, { message: "Invalid JSON request." });
        assert.equal(malformed.headers["x-content-type-options"], "nosniff");
        assert.equal(malformed.headers["x-frame-options"], "DENY");
        assert.equal(malformed.headers["referrer-policy"], "no-referrer");
        assert.equal(malformed.headers["x-powered-by"], undefined);
        assert.equal(malformed.headers["strict-transport-security"], undefined);
        const large = await login({ password: "a".repeat(9000) });
        assert.equal(large.status, 413);
        const largeJson = await request(app)
            .post("/api/projects")
            .send({ name: "a".repeat(105000) });
        assert.equal(largeJson.status, 413);
    });

    await t.test("new passwords cannot be silently truncated by bcrypt", async () => {
        const response = await request(app)
            .post("/api/auth/register")
            .send({
                name: "Long password fixture",
                email: "long@example.test",
                password: "é".repeat(37),
            });
        assert.equal(response.status, 400);
        assert.match(response.body.message, /72 bytes/);
        assert.equal(await User.exists({ email: "long@example.test" }), null);
    });
});

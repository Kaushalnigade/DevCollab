const crypto = require("crypto");
const test = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const request = require("supertest");
const mongoose = require("mongoose");

const { createTestContext } = require("./support/testContext");
const { expectStatus, withAuth } = require("./support/fixtures");
const User = require("../models/User");
const { createLoginLimiter, readLoginLimits } = require("../services/loginRateLimit");

const makeEmail = (label) => `${label}-${crypto.randomUUID()}@example.test`;
const register = (app, payload) => request(app).post("/api/auth/register").send(payload);
const login = (app, payload) => request(app).post("/api/auth/login").send(payload);
const containsSensitiveAuthData = (value, secret) => {
    const serialized = JSON.stringify(value);
    return (
        /"password"\s*:|stack|mongodb|E:\\|JWT_SECRET|CastError/i.test(serialized) ||
        serialized.includes(secret)
    );
};

const assertNoUserForEmail = async (email) => {
    if (typeof email === "string") {
        assert.equal(await User.countDocuments({ email: email.trim().toLowerCase() }), 0);
    }
};

test("authentication and JWT API integration suite", { timeout: 240000 }, async (t) => {
    const context = await createTestContext();
    t.after(() => context.close());
    await context.connectDatabase();
    // The legacy regression suite concentrates all synthetic cases on one loopback IP.
    context.app.locals.loginLimiter = createLoginLimiter({
        configuration: () => ({ ...readLoginLimits({}), ip: 200 }),
    });
    const secret = process.env.JWT_SECRET;

    await t.test("AUTH-001 valid registration creates a normalized, safe user", async () => {
        const email = makeEmail("auth001");
        const response = await register(context.app, {
            name: "  Authentication Owner  ",
            email: `  ${email.toUpperCase()}  `,
            password: "valid-password",
        });
        expectStatus(response, 201, "valid registration");
        assert.equal(response.body.user.name, "Authentication Owner");
        assert.equal(response.body.user.email, email);
        assert.equal(Object.hasOwn(response.body.user, "password"), false);
        assert.equal(await User.countDocuments({ email }), 1);
    });

    await t.test(
        "AUTH-002 duplicate registration returns conflict without another record",
        async () => {
            const email = makeEmail("auth002");
            const payload = { name: "Duplicate", email, password: "secret1" };
            expectStatus(await register(context.app, payload), 201, "first registration");
            const before = await User.countDocuments({ email });
            const duplicate = await register(context.app, payload);
            expectStatus(duplicate, 409, "duplicate registration");
            assert.equal(await User.countDocuments({ email }), before);
        }
    );

    await t.test("AUTH-003 duplicate registration is case-insensitive", async () => {
        const email = makeEmail("auth003");
        expectStatus(
            await register(context.app, { name: "Original", email, password: "secret1" }),
            201,
            "initial registration"
        );
        const duplicate = await register(context.app, {
            name: "Case Variant",
            email: email.toUpperCase(),
            password: "secret2",
        });
        expectStatus(duplicate, 409, "case-variant duplicate registration");
        assert.equal(await User.countDocuments({ email }), 1);
    });

    await t.test("AUTH-004 registration without name is rejected", async () => {
        const email = makeEmail("auth004");
        expectStatus(
            await register(context.app, { email, password: "secret1" }),
            400,
            "missing name"
        );
        await assertNoUserForEmail(email);
    });

    await t.test("AUTH-005 registration without email is rejected", async () => {
        const before = await User.countDocuments();
        expectStatus(
            await register(context.app, { name: "Missing Email", password: "secret1" }),
            400,
            "missing email"
        );
        assert.equal(await User.countDocuments(), before);
    });

    await t.test("AUTH-006 registration without password is rejected", async () => {
        const email = makeEmail("auth006");
        expectStatus(
            await register(context.app, { name: "Missing Password", email }),
            400,
            "missing password"
        );
        await assertNoUserForEmail(email);
    });

    await t.test(
        "AUTH-007 invalid email formats are rejected without database records",
        async (subtest) => {
            const invalidEmails = [
                "invalid",
                "missing-at.example.test",
                "@example.test",
                "user@",
                "user@example",
            ];
            for (const [index, email] of invalidEmails.entries()) {
                await subtest.test(`invalid email case ${index + 1}`, async () => {
                    const before = await User.countDocuments();
                    expectStatus(
                        await register(context.app, {
                            name: "Bad Email",
                            email,
                            password: "secret1",
                        }),
                        400,
                        "invalid email"
                    );
                    assert.equal(await User.countDocuments(), before);
                });
            }
        }
    );

    await t.test("AUTH-008 password shorter than six characters is rejected", async () => {
        const email = makeEmail("auth008");
        expectStatus(
            await register(context.app, { name: "Short Password", email, password: "12345" }),
            400,
            "short password"
        );
        await assertNoUserForEmail(email);
    });

    await t.test("AUTH-009 password exactly six characters is accepted", async () => {
        const email = makeEmail("auth009");
        expectStatus(
            await register(context.app, { name: "Minimum Password", email, password: "123456" }),
            201,
            "minimum-length password"
        );
        assert.equal(await User.countDocuments({ email }), 1);
    });

    await t.test(
        "AUTH-009a registration rejects whitespace-only passwords without creating a user",
        async () => {
            const email = makeEmail("auth009a");
            const before = await User.countDocuments();
            const response = await register(context.app, {
                name: "Whitespace Password",
                email,
                password: "      ",
            });
            expectStatus(response, 400, "whitespace-only password");
            assert.equal(await User.countDocuments(), before);
            await assertNoUserForEmail(email);
        }
    );

    await t.test("AUTH-010 database stores a password hash and API never returns it", async () => {
        const email = makeEmail("auth010");
        const plaintext = "password-private-10";
        const response = await register(context.app, {
            name: "Hash Check",
            email,
            password: plaintext,
        });
        expectStatus(response, 201, "password hash registration");
        assert.equal(JSON.stringify(response.body).includes(plaintext), false);

        const storedUser = await User.findOne({ email }).select("+password");
        assert.ok(storedUser.password);
        assert.notEqual(storedUser.password, plaintext);
        assert.equal(await bcrypt.compare(plaintext, storedUser.password), true);
        assert.equal(JSON.stringify(response.body).includes(storedUser.password), false);
    });

    await t.test("AUTH-011 valid login returns a usable JWT without password data", async () => {
        const email = makeEmail("auth011");
        const password = "correct-password";
        expectStatus(
            await register(context.app, { name: "Login User", email, password }),
            201,
            "login fixture registration"
        );
        const response = await login(context.app, { email, password });
        expectStatus(response, 200, "valid login");
        assert.equal(typeof response.body.token, "string");
        assert.equal(Object.hasOwn(response.body, "password"), false);
        assert.equal(Object.hasOwn(response.body, "user"), false);
        const profile = await withAuth(context.app, response.body.token).get("/api/auth/me");
        expectStatus(profile, 200, "JWT protected profile request");
        assert.equal(profile.body.email, email);
        assert.equal(Object.hasOwn(profile.body, "password"), false);
    });

    await t.test("AUTH-012 incorrect password is rejected without changing the user", async () => {
        const email = makeEmail("auth012");
        expectStatus(
            await register(context.app, { name: "Wrong Password", email, password: "correct1" }),
            201,
            "login fixture registration"
        );
        const before = await User.findOne({ email }).select("+password").lean();
        const response = await login(context.app, { email, password: "incorrect" });
        expectStatus(response, 400, "incorrect password login");
        assert.equal(Object.hasOwn(response.body, "token"), false);
        const after = await User.findOne({ email }).select("+password").lean();
        assert.equal(after.password, before.password);
        assert.equal(after.updatedAt.getTime(), before.updatedAt.getTime());
    });

    await t.test(
        "AUTH-013 registered and unregistered login failures share a generic response",
        async () => {
            const registeredEmail = makeEmail("auth013-known");
            expectStatus(
                await register(context.app, {
                    name: "Generic Error User",
                    email: registeredEmail,
                    password: "correct1",
                }),
                201,
                "generic-error fixture registration"
            );
            const wrongPassword = await login(context.app, {
                email: registeredEmail,
                password: "incorrect",
            });
            const unknownEmail = await login(context.app, {
                email: makeEmail("auth013-unknown"),
                password: "incorrect",
            });
            expectStatus(wrongPassword, 400, "wrong-password response");
            expectStatus(unknownEmail, 400, "unknown-email response");
            assert.deepEqual(unknownEmail.body, wrongPassword.body);
            assert.equal(Object.hasOwn(unknownEmail.body, "token"), false);
        }
    );

    await t.test(
        "AUTH-014 uppercase and mixed-case login email variants are accepted",
        async (subtest) => {
            const email = makeEmail("auth014");
            const password = "case-password";
            expectStatus(
                await register(context.app, { name: "Case Login", email, password }),
                201,
                "case login registration"
            );
            const variants = [email.toUpperCase(), email.replace("auth014", "AuTh014")];
            for (const variant of variants) {
                await subtest.test(
                    `login with ${variant === variants[0] ? "uppercase" : "mixed-case"} email`,
                    async () => {
                        const response = await login(context.app, { email: variant, password });
                        expectStatus(response, 200, "case-insensitive login");
                        assert.equal(typeof response.body.token, "string");
                    }
                );
            }
        }
    );

    await t.test(
        "AUTH-015 missing login fields return a safe invalid-credentials response",
        async (subtest) => {
            const cases = [
                { name: "missing email", payload: { password: "secret1" } },
                { name: "missing password", payload: { email: makeEmail("auth015") } },
                { name: "both missing", payload: {} },
            ];
            for (const { name, payload } of cases) {
                await subtest.test(name, async () => {
                    const response = await login(context.app, payload);
                    expectStatus(response, 400, name);
                    assert.equal(Object.hasOwn(response.body, "token"), false);
                    assert.equal(containsSensitiveAuthData(response.body, secret), false);
                });
            }
        }
    );

    await t.test(
        "AUTH-016 NoSQL operator-shaped login inputs cannot authenticate",
        async (subtest) => {
            expectStatus(
                await register(context.app, {
                    name: "NoSQL Login Fixture",
                    email: makeEmail("auth016-existing"),
                    password: "synthetic-password",
                }),
                201,
                "NoSQL login fixture registration"
            );
            const payloads = [
                { email: { $ne: null }, password: { $ne: null } },
                { email: makeEmail("auth016"), password: { $ne: null } },
            ];
            for (const [index, payload] of payloads.entries()) {
                await subtest.test(`operator input case ${index + 1}`, async () => {
                    const before = await User.countDocuments();
                    const response = await login(context.app, payload);
                    assert.equal(await User.countDocuments(), before);
                    expectStatus(response, 400, "malformed NoSQL login input");
                    assert.equal(Object.hasOwn(response.body, "token"), false);
                });
            }
        }
    );

    await t.test("AUTH-017 NoSQL operator-shaped registration input creates no user", async () => {
        const before = await User.countDocuments();
        const response = await register(context.app, {
            name: "Operator Registration",
            email: { $ne: null },
            password: "secret1",
        });
        assert.equal(await User.countDocuments(), before);
        expectStatus(response, 400, "malformed NoSQL registration input");
        assert.equal(Object.hasOwn(response.body, "user"), false);
    });

    await t.test("AUTH-018 valid JWT grants access to the protected profile endpoint", async () => {
        const email = makeEmail("auth018");
        const password = "valid-token-password";
        expectStatus(
            await register(context.app, { name: "Token User", email, password }),
            201,
            "JWT fixture registration"
        );
        const session = await login(context.app, { email, password });
        expectStatus(session, 200, "JWT fixture login");
        const profile = await withAuth(context.app, session.body.token).get("/api/auth/me");
        expectStatus(profile, 200, "valid JWT protected endpoint");
        assert.equal(profile.body.email, email);
    });

    await t.test("AUTH-019 request without JWT cannot access protected data", async () => {
        const response = await request(context.app).get("/api/auth/me");
        expectStatus(response, 401, "missing JWT");
        assert.equal(Object.hasOwn(response.body, "user"), false);
    });

    await t.test("AUTH-020 malformed and invalid JWTs are rejected", async (subtest) => {
        const tokens = ["not-a-jwt", "a.b", ""];
        for (const [index, token] of tokens.entries()) {
            await subtest.test(`invalid token ${index + 1}`, async () => {
                const response = await request(context.app)
                    .get("/api/auth/me")
                    .set("Authorization", `Bearer ${token}`);
                expectStatus(response, 401, "invalid JWT");
                assert.equal(Object.hasOwn(response.body, "email"), false);
            });
        }
    });

    await t.test("AUTH-021 expired JWT is rejected", async () => {
        const userId = new mongoose.Types.ObjectId();
        const token = jwt.sign({ id: userId }, secret, { expiresIn: -1 });
        const response = await request(context.app)
            .get("/api/auth/me")
            .set("Authorization", `Bearer ${token}`);
        expectStatus(response, 401, "expired JWT");
    });

    await t.test("AUTH-022 tampered JWT payload and signature are rejected", async (subtest) => {
        const email = makeEmail("auth022");
        const registration = await register(context.app, {
            name: "Tamper Target",
            email,
            password: "synthetic-password",
        });
        expectStatus(registration, 201, "tamper-target registration");
        const validToken = jwt.sign({ id: registration.body.user._id }, secret, {
            expiresIn: "7d",
        });
        const parts = validToken.split(".");
        const alteredPayload = Buffer.from(
            JSON.stringify({ id: new mongoose.Types.ObjectId() })
        ).toString("base64url");
        const tamperedTokens = [
            `${parts[0]}.${alteredPayload}.${parts[2]}`,
            `${parts[0]}.${parts[1]}.${parts[2].slice(0, -1)}x`,
        ];
        for (const [index, token] of tamperedTokens.entries()) {
            await subtest.test(`tampered token ${index + 1}`, async () => {
                const response = await request(context.app)
                    .get("/api/auth/me")
                    .set("Authorization", `Bearer ${token}`);
                expectStatus(response, 401, "tampered JWT");
                assert.equal(Object.hasOwn(response.body, "email"), false);
            });
        }
    });

    await t.test("AUTH-023 valid token for a removed synthetic user is rejected", async () => {
        const registration = await register(context.app, {
            name: "Disposable Token User",
            email: makeEmail("auth023"),
            password: "synthetic-password",
        });
        expectStatus(registration, 201, "disposable user registration");
        const userId = registration.body.user._id;
        const token = jwt.sign({ id: userId }, secret, { expiresIn: "7d" });
        await User.deleteOne({ _id: userId });
        const response = await request(context.app)
            .get("/api/auth/me")
            .set("Authorization", `Bearer ${token}`);
        expectStatus(response, 401, "JWT for removed account");
    });

    await t.test(
        "AUTH-024 concurrent duplicate registration creates exactly one user",
        async () => {
            const email = makeEmail("auth024");
            const attempts = Array.from({ length: 5 }, () =>
                register(context.app, { name: "Concurrent User", email, password: "secret1" })
            );
            const responses = await Promise.all(attempts);
            const statuses = responses.map((response) => response.status);
            assert.equal(statuses.filter((status) => status === 201).length, 1);
            assert.equal(statuses.filter((status) => status === 409).length, 4);
            assert.equal(statuses.filter((status) => status >= 500).length, 0);
            assert.equal(await User.countDocuments({ email }), 1);
        }
    );

    await t.test("AUTH-025 auth error responses do not expose internals or secrets", async () => {
        expectStatus(
            await register(context.app, {
                name: "NoSQL Error Fixture",
                email: makeEmail("auth025-existing"),
                password: "synthetic-password",
            }),
            201,
            "NoSQL error fixture registration"
        );
        const response = await login(context.app, {
            email: { $ne: null },
            password: { $ne: null },
        });
        expectStatus(response, 400, "malformed login error response");
        assert.deepEqual(response.body, { message: "Invalid Email or Password" });
        assert.equal(Object.hasOwn(response.body, "token"), false);
        assert.equal(containsSensitiveAuthData(response.body, secret), false);
    });

    await t.test(
        "AUTH-031 unexpected login failures return a generic error and keep safe diagnostics",
        async () => {
            const originalFindOne = User.findOne;
            const originalConsoleError = console.error;
            const capturedLogs = [];
            const email = makeEmail("auth031");
            const password = "synthetic-login-password";
            User.findOne = () => ({
                select: async () => {
                    throw new Error("synthetic database diagnostic");
                },
            });
            console.error = (...args) => capturedLogs.push(args);

            try {
                const response = await login(context.app, { email, password });
                expectStatus(response, 500, "unexpected login failure");
                assert.deepEqual(response.body, {
                    message: "Login failed. Please try again.",
                });
                assert.equal(Object.hasOwn(response.body, "token"), false);
                assert.equal(containsSensitiveAuthData(response.body, secret), false);
                assert.equal(capturedLogs.length, 1);
                assert.deepEqual(capturedLogs, [["Login failed."]]);
                assert.equal(JSON.stringify(capturedLogs).includes(password), false);
                assert.equal(JSON.stringify(capturedLogs).includes(email), false);
            } finally {
                User.findOne = originalFindOne;
                console.error = originalConsoleError;
            }
        }
    );

    await t.test("AUTH-026 JWT signed with an incorrect secret is rejected", async () => {
        const registration = await register(context.app, {
            name: "Wrong Secret User",
            email: makeEmail("auth026"),
            password: "synthetic-password",
        });
        expectStatus(registration, 201, "wrong-secret fixture registration");
        const token = jwt.sign({ id: registration.body.user._id }, `${secret}-wrong`, {
            expiresIn: "7d",
        });
        const response = await request(context.app)
            .get("/api/auth/me")
            .set("Authorization", `Bearer ${token}`);
        expectStatus(response, 401, "wrong-secret JWT");
    });

    await t.test("AUTH-027 malformed authorization headers are rejected", async (subtest) => {
        const headers = ["Basic token", "Bearer", "Bearer ", "token", "Bearer one two"];
        for (const [index, authorization] of headers.entries()) {
            await subtest.test(`header case ${index + 1}`, async () => {
                const response = await request(context.app)
                    .get("/api/auth/me")
                    .set("Authorization", authorization);
                expectStatus(response, 401, "malformed authorization header");
            });
        }
    });

    await t.test(
        "AUTH-028 registration trims email but login whitespace is also expected to normalize",
        async (subtest) => {
            const email = makeEmail("auth028");
            const password = "whitespace-password";
            expectStatus(
                await register(context.app, {
                    name: "Whitespace Email",
                    email: ` ${email} `,
                    password,
                }),
                201,
                "registration trims email whitespace"
            );
            assert.equal(await User.countDocuments({ email }), 1);
            const variants = [
                email,
                email.toUpperCase(),
                email.replace("auth028", "AuTh028"),
                ` ${email}`,
                `${email} `,
                ` ${email} `,
            ];
            for (const [index, variant] of variants.entries()) {
                await subtest.test(`email normalization variant ${index + 1}`, async () => {
                    const response = await login(context.app, { email: variant, password });
                    expectStatus(response, 200, "normalized login email");
                    assert.equal(typeof response.body.token, "string");
                });
            }
        }
    );

    await t.test(
        "AUTH-029 invalid field data types are rejected as client input",
        async (subtest) => {
            const invalidValues = [42, { value: "x" }, ["x"], null, true];
            for (const field of ["name", "email", "password"]) {
                for (const [index, value] of invalidValues.entries()) {
                    await subtest.test(`${field} type case ${index + 1}`, async () => {
                        const before = await User.countDocuments();
                        const payload = {
                            name: "Type Validation",
                            email: makeEmail(`auth029-${field}`),
                            password: "secret1",
                        };
                        payload[field] = value;
                        const response = await register(context.app, payload);
                        assert.equal(await User.countDocuments(), before);
                        expectStatus(response, 400, `${field} invalid type`);
                    });
                }
            }
        }
    );

    await t.test(
        "AUTH-030 JWT contract is HS256 with an id claim and seven-day expiry",
        async () => {
            const email = makeEmail("auth030");
            const password = "jwt-contract-password";
            expectStatus(
                await register(context.app, { name: "JWT Contract", email, password }),
                201,
                "JWT contract registration"
            );
            const response = await login(context.app, { email, password });
            expectStatus(response, 200, "JWT contract login");
            const decoded = jwt.decode(response.body.token, { complete: true });
            assert.equal(decoded.header.alg, "HS256");
            assert.equal(decoded.payload.id, String((await User.findOne({ email }))._id));
            assert.equal(Number.isInteger(decoded.payload.iat), true);
            assert.equal(decoded.payload.exp - decoded.payload.iat, 7 * 24 * 60 * 60);
            assert.equal(jwt.verify(response.body.token, secret).id, decoded.payload.id);
            assert.equal(Object.hasOwn(decoded.payload, "password"), false);
        }
    );

    await t.test(
        "registration rejects empty and whitespace-only required fields safely",
        async (subtest) => {
            const cases = [
                {
                    name: "empty name",
                    payload: { name: "", email: makeEmail("auth-empty-name"), password: "secret1" },
                },
                {
                    name: "whitespace name",
                    payload: {
                        name: "   ",
                        email: makeEmail("auth-space-name"),
                        password: "secret1",
                    },
                },
                {
                    name: "empty email",
                    payload: { name: "Required", email: "", password: "secret1" },
                },
                {
                    name: "whitespace email",
                    payload: { name: "Required", email: "   ", password: "secret1" },
                },
                {
                    name: "empty password",
                    payload: {
                        name: "Required",
                        email: makeEmail("auth-empty-password"),
                        password: "",
                    },
                },
                {
                    name: "null required values",
                    payload: { name: null, email: null, password: null },
                },
            ];
            for (const { name, payload } of cases) {
                await subtest.test(name, async () => {
                    const before = await User.countDocuments();
                    const response = await register(context.app, payload);
                    expectStatus(response, 400, name);
                    assert.equal(await User.countDocuments(), before);
                });
            }
        }
    );

    await t.test(
        "AUTH-032 login rejects non-string credentials before database queries",
        async (subtest) => {
            const originalFindOne = User.findOne;
            let queryCount = 0;
            User.findOne = function (...args) {
                queryCount += 1;
                return originalFindOne.apply(this, args);
            };

            try {
                for (const field of ["email", "password"]) {
                    for (const [index, value] of [42, { $ne: null }, [], null, true].entries()) {
                        await subtest.test(`${field} invalid type case ${index + 1}`, async () => {
                            const payload = {
                                email: makeEmail(`auth032-${field}`),
                                password: "synthetic-password",
                            };
                            payload[field] = value;
                            const response = await login(context.app, payload);
                            expectStatus(response, 400, `${field} invalid type`);
                            assert.deepEqual(response.body, {
                                message: "Invalid Email or Password",
                            });
                            assert.equal(Object.hasOwn(response.body, "token"), false);
                        });
                    }
                }
                assert.equal(queryCount, 0);
            } finally {
                User.findOne = originalFindOne;
            }
        }
    );

    await t.test("AUTH-033 passwords with internal spaces retain their exact value", async () => {
        const email = makeEmail("auth033");
        const password = "pass word";
        expectStatus(
            await register(context.app, { name: "Internal Password Space", email, password }),
            201,
            "internal-space password registration"
        );
        expectStatus(
            await login(context.app, { email, password }),
            200,
            "login with exact internal-space password"
        );
        expectStatus(
            await login(context.app, { email, password: "password" }),
            400,
            "internal password spaces are significant"
        );
    });

    await t.test("AUTH-034 leading and trailing password spaces are preserved", async () => {
        const email = makeEmail("auth034");
        const password = " pass word ";
        expectStatus(
            await register(context.app, { name: "Outer Password Spaces", email, password }),
            201,
            "leading-and-trailing-space password registration"
        );
        expectStatus(
            await login(context.app, { email, password }),
            200,
            "login with exact leading-and-trailing-space password"
        );
        expectStatus(
            await login(context.app, { email, password: password.trim() }),
            400,
            "login must not trim password spaces"
        );
    });

    await t.test(
        "AUTH-035 existing whitespace-only passwords remain login compatible",
        async () => {
            const email = makeEmail("auth035-existing");
            const password = "      ";
            const passwordHash = await bcrypt.hash(password, 10);
            await User.create({
                name: "Legacy Whitespace Password",
                email,
                password: passwordHash,
            });

            const response = await login(context.app, { email, password });
            expectStatus(response, 200, "login with previously stored whitespace-only password");
            assert.equal(typeof response.body.token, "string");
        }
    );
});

const test = require("node:test");
const assert = require("node:assert/strict");
const nodemailer = require("nodemailer");
const { createEmailService, getSafeDiagnostic } = require("../services/emailService");

const validEnvironment = () => ({
    SMTP_HOST: "smtp.gmail.com",
    SMTP_PORT: "587",
    SMTP_USER: "sender@example.test",
    SMTP_APP_PASSWORD: "a1b2c3d4e5f6g7h8",
    SMTP_FROM: "sender@example.test",
});

const validMessage = () => ({
    to: "recipient@example.test",
    subject: "Test message",
    text: "Plain text body",
    html: "<p>HTML body</p>",
});

test("email service lazily creates a Gmail STARTTLS transporter and sends a message", async () => {
    const environment = validEnvironment();
    let transportOptions;
    let factoryCalls = 0;
    const sentMessages = [];
    const service = createEmailService({
        env: environment,
        transporterFactory: (options) => {
            factoryCalls += 1;
            transportOptions = options;
            return {
                async sendMail(message) {
                    sentMessages.push(message);
                    return { messageId: "synthetic-message-id" };
                },
            };
        },
    });

    assert.equal(factoryCalls, 0);
    assert.deepEqual(await service.sendEmail(validMessage()), { accepted: true });

    assert.equal(factoryCalls, 1);
    assert.equal(transportOptions.host, "smtp.gmail.com");
    assert.equal(transportOptions.port, 587);
    assert.equal(transportOptions.secure, false);
    assert.equal(transportOptions.requireTLS, true);
    assert.equal(transportOptions.tls.minVersion, "TLSv1.2");
    assert.equal(Object.hasOwn(transportOptions.tls, "rejectUnauthorized"), false);
    assert.equal(transportOptions.connectionTimeout > 0, true);
    assert.equal(transportOptions.greetingTimeout > 0, true);
    assert.equal(transportOptions.socketTimeout > 0, true);
    assert.deepEqual(sentMessages, [{ from: environment.SMTP_FROM, ...validMessage() }]);

    await service.sendEmail(validMessage());
    assert.equal(factoryCalls, 1);
    assert.equal(sentMessages.length, 2);
});

test("email service accepts display-name senders and preserves the configured sender", async () => {
    const sender = "DevCollab <sender@example.test>";
    const environment = { ...validEnvironment(), SMTP_FROM: sender };
    let sentMessage;
    const service = createEmailService({
        env: environment,
        transporterFactory: () => ({
            async sendMail(message) {
                sentMessage = message;
                return { messageId: "synthetic-message-id" };
            },
        }),
    });

    assert.deepEqual(await service.sendEmail(validMessage()), { accepted: true });
    assert.equal(sentMessage.from, sender);
});

test("email service rejects missing configuration before creating a transporter", async (t) => {
    const requiredSettings = [
        "SMTP_HOST",
        "SMTP_PORT",
        "SMTP_USER",
        "SMTP_APP_PASSWORD",
        "SMTP_FROM",
    ];

    for (const setting of requiredSettings) {
        await t.test(`missing ${setting}`, async () => {
            const environment = validEnvironment();
            delete environment[setting];
            let factoryCalls = 0;
            const service = createEmailService({
                env: environment,
                transporterFactory: () => {
                    factoryCalls += 1;
                    return { sendMail: async () => ({}) };
                },
            });

            await assert.rejects(service.sendEmail(validMessage()), (error) => {
                assert.equal(error.code, "EMAIL_NOT_CONFIGURED");
                assert.equal(
                    error.message,
                    "Email delivery is not configured. Set the backend SMTP environment variables."
                );
                assert.deepEqual(getSafeDiagnostic(error), {
                    category: "Missing environment variables",
                    code: "EMAIL_NOT_CONFIGURED",
                });
                return true;
            });
            assert.equal(factoryCalls, 0);
        });
    }
});

test("email service rejects invalid Gmail host, port, and mailbox settings", async (t) => {
    const invalidSettings = [
        ["SMTP_HOST", "smtp.example.test"],
        ["SMTP_PORT", "465"],
        ["SMTP_USER", "not-an-email"],
        ["SMTP_FROM", "not-an-email"],
    ];

    for (const [setting, value] of invalidSettings) {
        await t.test(`invalid ${setting}`, async () => {
            const environment = { ...validEnvironment(), [setting]: value };
            const service = createEmailService({
                env: environment,
                transporterFactory: () => {
                    throw new Error("Must not construct transport for invalid settings");
                },
            });

            await assert.rejects(service.sendEmail(validMessage()), (error) => {
                assert.equal(error.code, "EMAIL_CONFIGURATION_INVALID");
                assert.equal(
                    error.message,
                    "Email delivery configuration is invalid. Check the backend SMTP settings."
                );
                assert.deepEqual(getSafeDiagnostic(error), {
                    category: "Invalid SMTP configuration",
                    code: "EMAIL_CONFIGURATION_INVALID",
                });
                return true;
            });
        });
    }
});

test("email service rejects malformed, multiple, and header-injected sender addresses", async (t) => {
    const invalidSenders = [
        "DevCollab sender@example.test",
        "DevCollab <not-an-email>",
        "DevCollab <first@example.test>, Other <second@example.test>",
        "DevCollab <sender@example.test>\r\nBcc: attacker@example.test",
        "DevCollab <sender@example.test>\nBcc: attacker@example.test",
        "DevCollab <sender@example.test>\tBcc: attacker@example.test",
        "   <sender@example.test>",
        '"" <sender@example.test>',
        "DevCollab <>",
    ];

    for (const sender of invalidSenders) {
        await t.test("invalid sender", async () => {
            let transporterCreated = false;
            const service = createEmailService({
                env: { ...validEnvironment(), SMTP_FROM: sender },
                transporterFactory: () => {
                    transporterCreated = true;
                    return { sendMail: async () => ({}) };
                },
            });

            await assert.rejects(service.sendEmail(validMessage()), {
                code: "EMAIL_CONFIGURATION_INVALID",
                message:
                    "Email delivery configuration is invalid. Check the backend SMTP settings.",
            });
            assert.equal(transporterCreated, false);
        });
    }
});

test("email service distinguishes invalid App Password format without exposing its value", async (t) => {
    const invalidPasswords = ["too-short", "has spaces 123", "contains-symbol!!"];

    for (const password of invalidPasswords) {
        await t.test("invalid password shape", async () => {
            const service = createEmailService({
                env: { ...validEnvironment(), SMTP_APP_PASSWORD: password },
                transporterFactory: () => {
                    throw new Error("Transporter must not be created for invalid credentials");
                },
            });

            await assert.rejects(service.sendEmail(validMessage()), (error) => {
                assert.equal(error.code, "EMAIL_APP_PASSWORD_FORMAT_INVALID");
                assert.equal(
                    error.message,
                    "The SMTP App Password format is invalid. Check the backend SMTP settings."
                );
                assert.deepEqual(getSafeDiagnostic(error), {
                    category: "Invalid App Password format",
                    code: "EMAIL_APP_PASSWORD_FORMAT_INVALID",
                });
                assert.equal(error.message.includes(password), false);
                return true;
            });
        });
    }
});

test("email service validates message fields before sending", async (t) => {
    const invalidMessages = [
        null,
        {},
        { ...validMessage(), to: "invalid" },
        { ...validMessage(), to: "Recipient <recipient@example.test>" },
        { ...validMessage(), subject: "Subject\r\nInjected: true" },
        { to: "recipient@example.test", subject: "No body" },
    ];

    for (const [index, message] of invalidMessages.entries()) {
        await t.test(`invalid message ${index + 1}`, async () => {
            let sendCalls = 0;
            const service = createEmailService({
                env: validEnvironment(),
                transporterFactory: () => ({
                    async sendMail() {
                        sendCalls += 1;
                    },
                }),
            });

            await assert.rejects(service.sendEmail(message), {
                code: "EMAIL_MESSAGE_INVALID",
                message: "Email message is invalid.",
            });
            assert.equal(sendCalls, 0);
        });
    }
});

test("email service hides transporter construction errors", async () => {
    const service = createEmailService({
        env: validEnvironment(),
        transporterFactory: () => {
            throw new Error("synthetic provider error with synthetic-app-password");
        },
    });

    await assert.rejects(service.sendEmail(validMessage()), {
        code: "EMAIL_TRANSPORT_UNAVAILABLE",
        message: "Email delivery is temporarily unavailable.",
    });
});

test("email service classifies SMTP errors without exposing provider details or retrying", async (t) => {
    const failures = [
        [
            "authentication failure",
            Object.assign(new Error("Invalid login: a1b2c3d4e5f6g7h8"), { code: "EAUTH" }),
            "SMTP authentication failure",
            "SMTP_AUTHENTICATION_FAILED",
        ],
        [
            "TLS negotiation failure",
            Object.assign(new Error("TLS failed for smtp-secret.example"), { code: "ETLS" }),
            "TLS negotiation failure",
            "SMTP_TLS_NEGOTIATION_FAILED",
        ],
        [
            "SMTP timeout",
            Object.assign(new Error("timeout to secret host"), { code: "ETIMEDOUT" }),
            "Connection timeout",
            "SMTP_CONNECTION_TIMEOUT",
        ],
        [
            "connection failure",
            Object.assign(new Error("ECONNREFUSED secret"), { code: "ECONNREFUSED" }),
            "DNS or connection failure",
            "SMTP_DNS_OR_CONNECTION_FAILED",
        ],
        [
            "sender rejection",
            Object.assign(new Error("address rejected: private@example.test"), {
                responseCode: 553,
                command: "MAIL FROM",
            }),
            "Sender or recipient rejected",
            "SMTP_ADDRESS_REJECTED",
        ],
        [
            "unexpected provider error",
            Object.assign(new Error("provider leaked details a1b2c3d4e5f6g7h8"), {
                code: "EUNEXPECTED_PRIVATE_CODE",
            }),
            "Unexpected SMTP error",
            "SMTP_UNEXPECTED_ERROR",
        ],
    ];

    for (const [name, providerError, category, diagnosticCode] of failures) {
        await t.test(name, async () => {
            let sendCalls = 0;
            const service = createEmailService({
                env: validEnvironment(),
                transporterFactory: () => ({
                    async sendMail() {
                        sendCalls += 1;
                        throw providerError;
                    },
                }),
            });
            const originalConsoleError = console.error;
            const logCalls = [];
            console.error = (...args) => logCalls.push(args);

            try {
                await assert.rejects(service.sendEmail(validMessage()), (error) => {
                    assert.equal(error.code, "EMAIL_DELIVERY_FAILED");
                    assert.equal(error.message, "Email delivery failed. Please try again later.");
                    assert.deepEqual(getSafeDiagnostic(error), { category, code: diagnosticCode });
                    assert.equal(error.message.includes("private"), false);
                    assert.equal(error.message.includes("a1b2c3d4e5f6g7h8"), false);
                    return true;
                });
            } finally {
                console.error = originalConsoleError;
            }

            assert.equal(sendCalls, 1);
            assert.deepEqual(logCalls, []);
        });
    }
});

test("email service permits injected mock delivery in test mode", async () => {
    const environment = { ...validEnvironment(), NODE_ENV: "test" };
    let sendCalls = 0;
    const service = createEmailService({
        env: environment,
        transporterFactory: () => ({
            async sendMail() {
                sendCalls += 1;
            },
        }),
    });

    assert.deepEqual(await service.sendEmail(validMessage()), { accepted: true });
    assert.equal(sendCalls, 1);
});

test("email service prevents real SMTP transport creation in automated test mode", async () => {
    const originalCreateTransport = nodemailer.createTransport;
    let realTransportAttempts = 0;
    nodemailer.createTransport = () => {
        realTransportAttempts += 1;
        throw new Error("A real transporter must not be created during tests");
    };

    try {
        const testEnvironmentMarkers = [
            { DEVCOLLAB_TEST_MODE: "1" },
            { NODE_TEST_CONTEXT: "child-v8" },
        ];
        for (const marker of testEnvironmentMarkers) {
            const service = createEmailService({ env: { ...validEnvironment(), ...marker } });
            await assert.rejects(service.sendEmail(validMessage()), {
                code: "EMAIL_DISABLED_IN_TEST",
                message: "SMTP delivery is disabled in automated test environments.",
            });
        }
        assert.equal(realTransportAttempts, 0);
    } finally {
        nodemailer.createTransport = originalCreateTransport;
    }
});

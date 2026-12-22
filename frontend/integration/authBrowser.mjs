import assert from "node:assert/strict";
import test from "node:test";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { createTestContext } from "../../backend/integration/support/testContext.js";
import { startSocketTestServer } from "../../backend/integration/support/socketServer.js";
import { createOtpService } from "../../backend/services/otpService.js";
import User from "../../backend/models/User.js";
import { emitToUser } from "../../backend/utils/socket.js";
import { eventually, openTestBrowser } from "./chrome.mjs";

test("browser authentication against an isolated backend", { timeout: 120000 }, async (t) => {
    const context = await createTestContext();
    t.after(() => context.close());
    await context.connectDatabase();
    const backend = await startSocketTestServer(context.app, context.allowedOrigins);
    t.after(() => backend.close());
    let now = Date.now();
    const sent = [];
    let finishDelayedSend;
    const delayedSend = new Promise((resolve) => {
        finishDelayedSend = resolve;
    });
    context.app.locals.otpService = createOtpService({
        env: {
            OTP_HMAC_SECRET: "synthetic-otp-browser-test-secret-only",
            OTP_RESEND_COOLDOWN_SECONDS: "2",
            OTP_MAX_RESENDS: "1",
        },
        now: () => new Date(now),
        sendVerificationEmail: async (message) => {
            if (message.email === "smtp-failure@example.test")
                throw new Error("Mock delivery failed");
            sent.push(message);
            if (message.email === "delayed-browser@example.test") await delayedSend;
        },
    });

    let capabilityOverride;
    let throttleLogin;
    const vite = await createServer({
        root: fileURLToPath(new URL("../", import.meta.url)),
        envDir: false,
        define: {
            "import.meta.env.VITE_API_URL": '"/api"',
            "import.meta.env.VITE_SOCKET_URL": "undefined",
        },
        plugins: [
            {
                name: "auth-capability-fixture",
                configureServer(server) {
                    server.middlewares.use("/api/auth/login", (_req, res, next) => {
                        if (!throttleLogin) return next();
                        res.writeHead(429, {
                            "Retry-After": "2",
                            "Content-Type": "application/json",
                        }).end(JSON.stringify({ message: "Synthetic login throttle." }));
                    });
                    server.middlewares.use("/api/config/auth", (_req, res, next) => {
                        if (!capabilityOverride) return next();
                        res.writeHead(503).end();
                    });
                },
            },
        ],
        server: {
            ws: false,
            host: "127.0.0.1",
            port: 0,
            strictPort: true,
            proxy: { "/api": backend.url, "/socket.io": { target: backend.url, ws: true } },
        },
    });
    t.after(() => vite.close());
    await vite.listen();
    const origin = "http://127.0.0.1:" + vite.httpServer.address().port;
    context.allowedOrigins.push(origin);

    await t.test(
        "legacy and verified account flows, profile, and socket revocation",
        async (sub) => {
            const browser = await openTestBrowser(sub, join(context.temporaryDirectory, "chrome"));
            const evaluate = browser.evaluate;
            const visit = (path) => browser.visit(origin + path);
            const see = (label) =>
                eventually(
                    () =>
                        evaluate((value) => document.body?.innerText.includes(value), label).catch(
                            () => false
                        ),
                    "Missing page text: " + label
                );
            const fill = (id, value) =>
                evaluate(
                    (field, text) => {
                        const input = document.getElementById(field);
                        Object.getOwnPropertyDescriptor(
                            HTMLInputElement.prototype,
                            "value"
                        ).set.call(input, text);
                        input.dispatchEvent(new Event("input", { bubbles: true }));
                    },
                    id,
                    value
                );
            const click = (label) =>
                evaluate((text) => {
                    const target = [...document.querySelectorAll("button, a")].find(
                        (item) =>
                            item.textContent.trim() === text && item.getClientRects().length > 0
                    );
                    if (!target || target.disabled) throw new Error("Button unavailable");
                    target.click();
                }, label);
            const fillPassword = async (password) => {
                await fill("password", password);
                await fill("confirmPassword", password);
            };
            const email = "new-browser@example.test";
            const legacyEmail = "legacy-browser@example.test";
            const password = "synthetic password";
            const advance = async (milliseconds) => {
                now += milliseconds;
                await evaluate((time) => {
                    Date.now = () => time;
                }, now);
            };
            const paste = (value) =>
                evaluate((code) => {
                    const data = new DataTransfer();
                    data.setData("text/plain", code);
                    document.getElementById("verification-code").dispatchEvent(
                        new ClipboardEvent("paste", {
                            clipboardData: data,
                            bubbles: true,
                            cancelable: true,
                        })
                    );
                }, value);
            const logout = async () => {
                await click("Log out");
                await see("Welcome back");
            };
            const login = async (address) => {
                await see("Welcome back");
                await fill("email", address);
                await fill("password", password);
                await evaluate(() => document.querySelector("form").requestSubmit());
            };
            const dashboard = () =>
                eventually(
                    () =>
                        evaluate(
                            () =>
                                location.pathname === "/dashboard" &&
                                Boolean(sessionStorage.getItem("token"))
                        ),
                    "Login did not reach the protected dashboard"
                );

            await visit("/register");
            await see("Create account");
            await fill("name", "Legacy browser user");
            await fill("email", legacyEmail);
            await fillPassword(password);
            await click("Create account");
            await see("Account created");
            const legacy = await User.findOne({ email: legacyEmail });
            assert.ok(legacy);
            await visit("/login");
            throttleLogin = true;
            await login(legacyEmail);
            await see("Too many sign-in attempts");
            assert.equal(await evaluate(() => sessionStorage.getItem("token")), null);
            assert.equal(
                await evaluate(() => document.querySelector("form button[type=submit]").disabled),
                true
            );
            throttleLogin = false;
            await advance(10000);
            await eventually(
                () => evaluate(() => !document.querySelector("form button[type=submit]").disabled),
                "Sign-in cooldown did not clear"
            );
            await login(legacyEmail);
            await dashboard();
            await see("Log out");
            await logout();

            process.env.EMAIL_VERIFICATION_ENABLED = "true";
            capabilityOverride = true;
            await visit("/register");
            await see("Registration options could not be loaded");
            capabilityOverride = false;
            await click("Try again");
            await see("Send verification code");
            assert.equal(await evaluate(() => Boolean(document.getElementById("password"))), false);
            await fill("email", "invalid");
            await click("Send verification code");
            assert.equal(sent.length, 0);
            await fill("email", "smtp-failure@example.test");
            await click("Send verification code");
            await see("Verification is temporarily unavailable");
            process.env.EMAIL_VERIFICATION_ENABLED = "false";
            await fill("email", email);
            await click("Send verification code");
            await see("Registration settings changed");
            assert.equal(await User.countDocuments({ email }), 0);
            process.env.EMAIL_VERIFICATION_ENABLED = "true";
            await click("Reload registration options");
            await see("Send verification code");
            await evaluate(() => {
                const form = document.querySelector("form");
                form.requestSubmit();
                form.requestSubmit();
            });
            await see("Verify your email");
            assert.equal(sent.length, 1);
            assert.equal(await User.countDocuments({ email }), 0);
            assert.equal(await evaluate(() => sessionStorage.getItem("token")), null);
            assert.equal(await evaluate(() => document.activeElement.id), "verification-code");
            await paste("00 123-4");
            assert.equal(
                await evaluate(() => document.getElementById("verification-code").value),
                "001234"
            );
            await paste(sent.at(-1).otp === "000000" ? "111111" : "000000");
            await click("Verify email");
            await see("This code is incorrect");
            await advance(3000);
            await see("Resend code");
            await click("Resend code");
            await see("A new code was sent");
            assert.equal(
                await evaluate(() => document.getElementById("verification-code").value),
                ""
            );
            await advance(3000);
            await see("Resend code");
            await click("Resend code");
            await see("The verification limit was reached");
            assert.equal(
                await evaluate(
                    () =>
                        [...document.querySelectorAll("button")].find(
                            (button) => button.textContent.trim() === "Resend code"
                        ).disabled
                ),
                true
            );
            await paste(sent.at(-1).otp);
            await click("Verify email");
            await see("Finish creating your account");
            assert.equal(await evaluate(() => document.getElementById("email").readOnly), true);
            assert.equal(await evaluate(() => sessionStorage.length), 0);
            await fill("name", "Verified browser user");
            await fillPassword(password);
            await fill("confirmPassword", "different password");
            await click("Create account");
            await see("Passwords do not match");
            await fill("confirmPassword", password);
            await click("Create account");
            await see("Account created. You can sign in now.");
            assert.ok((await User.findOne({ email })).emailVerifiedAt);
            assert.equal(await evaluate(() => sessionStorage.getItem("token")), null);

            await login(email);
            await dashboard();
            await visit("/profile");
            await see("Email verified");
            await click("Edit profile");
            assert.equal(
                await evaluate(() => document.querySelector('input[type="email"]').readOnly),
                true
            );
            await evaluate(() => {
                const input = document.querySelector('input[type="email"]').form.elements[0];
                Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(
                    input,
                    "Updated browser user"
                );
                input.dispatchEvent(new Event("input", { bubbles: true }));
            });
            await click("Save profile");
            await see("Profile saved");
            assert.ok(await User.exists({ email, name: "Updated browser user" }));
            await logout();

            await login(legacyEmail);
            await see("Verify your email");
            assert.equal(await evaluate(() => document.getElementById("password")), null);
            assert.equal(await evaluate(() => sessionStorage.getItem("token")), null);
            await eventually(
                () => backend.connectedClientsFor(legacy._id) === 0,
                "Socket was active before verification"
            );
            await click("Return to sign in");
            await see("Welcome back");
            now += 3000;
            await login(legacyEmail);
            await see("Verify your email");
            await paste(sent.at(-1).otp);
            await click("Verify email");
            await dashboard();
            assert.ok((await User.findById(legacy._id)).emailVerifiedAt);
            await eventually(
                () => backend.connectedClientsFor(legacy._id) > 0,
                "Socket did not connect after verification"
            );
            await User.updateOne({ _id: legacy._id }, { $inc: { tokenVersion: 1 } });
            await emitToUser(legacy._id, "newNotification", {});
            await see("Welcome back");
            assert.equal(await evaluate(() => sessionStorage.getItem("token")), null);
            await eventually(
                () => backend.connectedClientsFor(legacy._id) === 0,
                "Socket did not disconnect"
            );

            await visit("/register");
            await see("Send verification code");
            await fill("email", "refresh-browser@example.test");
            await click("Send verification code");
            await see("Verify your email");
            await visit("/register");
            await see("Send verification code");
            assert.equal(await evaluate(() => document.getElementById("verification-code")), null);

            await fill("email", "expired-browser@example.test");
            await click("Send verification code");
            await see("Verify your email");
            await paste(sent.at(-1).otp);
            await click("Verify email");
            await see("Finish creating your account");
            await advance(6 * 60_000);
            await fill("name", "Expired browser user");
            await fillPassword(password);
            await click("Create account");
            await see("Registration verification expired");
            assert.equal(await User.countDocuments({ email: "expired-browser@example.test" }), 0);

            await fill("email", "delayed-browser@example.test");
            await click("Send verification code");
            try {
                await eventually(
                    () => sent.at(-1)?.email === "delayed-browser@example.test",
                    "Delayed delivery was never started"
                );
                await click("Back home");
                await eventually(
                    () => evaluate(() => location.pathname === "/"),
                    "Navigation did not leave registration"
                );
            } finally {
                finishDelayedSend();
            }
            await visit("/register");
            await see("Send verification code");
            assert.equal(await evaluate(() => document.getElementById("verification-code")), null);
        }
    );
});

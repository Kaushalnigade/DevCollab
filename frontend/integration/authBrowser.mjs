import assert from "node:assert/strict";
import test from "node:test";
import { join } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { createTestContext } from "../../backend/integration/support/testContext.js";
import { startSocketTestServer } from "../../backend/integration/support/socketServer.js";
import { createOtpService } from "../../backend/services/otpService.js";
import User from "../../backend/models/User.js";
import Session from "../../backend/models/OtpVerificationSession.js";
import { emitToUser } from "../../backend/utils/socket.js";
import { eventually, openTestBrowser } from "./chrome.mjs";

const bcrypt = createRequire(new URL("../../backend/package.json", import.meta.url))("bcryptjs");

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
    const otpSettings = {
        OTP_HMAC_SECRET: "synthetic-otp-browser-test-secret-only",
        OTP_RESEND_COOLDOWN_SECONDS: "2",
        OTP_MAX_RESENDS: "1",
        OTP_SESSIONS_PER_IP_PER_HOUR: "100",
    };
    context.app.locals.otpService = createOtpService({
        env: otpSettings,
        now: () => new Date(now),
        sendVerificationEmail: async (message) => {
            if (message.email === "smtp-failure@example.test")
                throw new Error("Mock delivery failed");
            sent.push(message);
            if (message.email === "delayed-browser@example.test") await delayedSend;
        },
    });
    context.app.locals.sendAccountSecurityEmail = async () => {};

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
            const openProfile = async () => {
                await evaluate(() => {
                    if (location.pathname !== "/profile") {
                        document.querySelector('header a[href="/profile"]').click();
                    }
                });
                await see("My profile");
            };
            const logout = async (userId) => {
                await openProfile();
                await eventually(
                    () => backend.connectedClientsFor(userId) > 0,
                    "Socket was not connected before logout"
                );
                await evaluate(() => localStorage.setItem("token", "legacy-browser-fixture"));
                await click("Logout");
                await see("Welcome back");
                assert.ok(
                    await evaluate(
                        () =>
                            location.pathname === "/login" &&
                            sessionStorage.getItem("token") === null &&
                            localStorage.getItem("token") === null
                    )
                );
                await eventually(
                    () => backend.connectedClientsFor(userId) === 0,
                    "Logout did not disconnect the socket"
                );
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
            await logout(legacy._id);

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
            await openProfile();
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
            const updatedUser = await User.exists({ email, name: "Updated browser user" });
            assert.ok(updatedUser);
            await logout(updatedUser._id);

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
    await t.test("recovery and verified email change through the browser", async (sub) => {
        process.env.EMAIL_VERIFICATION_ENABLED = "true";
        process.env.ACCOUNT_MANAGEMENT_ENABLED = "false";
        otpSettings.OTP_RESEND_COOLDOWN_SECONDS = "60";
        otpSettings.OTP_MAX_RESENDS = "3";
        now = Date.now();
        const email = "manage-browser@example.test";
        const nextEmail = "manage-browser-changed@example.test";
        const originalPassword = "original browser-only password";
        const newPassword = "  new browser-only password  ";
        const user = await User.create({
            name: "Browser management fixture",
            email,
            emailVerifiedAt: new Date(now),
            password: await bcrypt.hash(originalPassword, 4),
        });
        const browser = await openTestBrowser(
            sub,
            join(context.temporaryDirectory, "chrome-manage")
        );
        const other = await openTestBrowser(
            sub,
            join(context.temporaryDirectory, "chrome-manage-other")
        );
        const { evaluate } = browser;
        const visit = (path) => browser.visit(origin + path);
        const see = (label, client = browser) =>
            eventually(
                () =>
                    client
                        .evaluate((text) => document.body?.innerText.includes(text), label)
                        .catch(() => false),
                "Missing account management text: " + label
            );
        const dashboard = (client = browser) =>
            eventually(
                () =>
                    client
                        .evaluate(
                            () =>
                                location.pathname === "/dashboard" &&
                                Boolean(sessionStorage.getItem("token"))
                        )
                        .catch(() => false),
                "Account management login did not reach the dashboard"
            );
        const fill = (label, value, client = browser) =>
            client.evaluate(
                (text, inputValue) => {
                    const entry = [...document.querySelectorAll("label")].find(
                        (label) => label.textContent.trim() === text
                    );
                    if (!entry?.control) throw new Error("Missing form field");
                    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(
                        entry.control,
                        inputValue
                    );
                    entry.control.dispatchEvent(new Event("input", { bubbles: true }));
                },
                label,
                value
            );
        const click = (label) =>
            eventually(
                () =>
                    evaluate((text) => {
                        const target = [...document.querySelectorAll("button, a")].find(
                            (item) =>
                                item.textContent.trim() === text &&
                                item.getClientRects().length &&
                                !item.disabled
                        );
                        if (!target) return false;
                        target.click();
                        return true;
                    }, label).catch(() => false),
                "Unavailable account management control: " + label
            );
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
        const login = async (address, password, client = browser) => {
            await see("Welcome back", client);
            await fill("Email address", address, client);
            await fill("Password", password, client);
            await client.evaluate(() => document.querySelector("form").requestSubmit());
        };
        const advance = async (milliseconds) => {
            now += milliseconds;
            await evaluate((time) => {
                Date.now = () => time;
            }, now);
        };
        const receivedCode = async (address, purpose) => {
            await eventually(
                () => sent.at(-1)?.email === address && sent.at(-1)?.purpose === purpose,
                "Mock did not receive the expected OTP"
            );
            await eventually(
                () => Session.exists({ email: address, purpose, status: "active" }),
                "OTP did not activate"
            );
            return sent.at(-1).otp;
        };

        await visit("/forgot-password");
        await see("Password recovery is currently unavailable.");
        await click("Return to sign in");
        await see("Welcome back");
        assert.equal(
            await evaluate(() => document.body.innerText.includes("Forgot password?")),
            false
        );
        process.env.ACCOUNT_MANAGEMENT_ENABLED = "true";
        await visit("/login");
        await click("Forgot password?");
        await browser.viewport(390, 844);
        await see("Registered email address");
        assert.equal(
            await evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
            true
        );
        await fill("Registered email address", "unknown-browser@example.test");
        await click("Send verification code");
        await see("If an eligible account exists, a verification code will be sent.");
        await click("Start again");
        await see("Registered email address");
        await visit("/forgot-password");
        await see("Registered email address");
        assert.equal(await evaluate(() => document.getElementById("verification-code")), null);

        const service = context.app.locals.otpService;
        const originalLimit = service.limitManagementRequests;
        let release;
        let entered;
        const blocked = new Promise((resolve) => {
            release = resolve;
        });
        const received = new Promise((resolve) => {
            entered = resolve;
        });
        service.limitManagementRequests = async (...args) => {
            if (args[0] === "recovery-start") {
                entered();
                await blocked;
            }
            return originalLimit(...args);
        };
        try {
            await fill("Registered email address", "abandoned-browser@example.test");
            await click("Send verification code");
            await Promise.race([
                received,
                new Promise((_, reject) => {
                    const timer = setTimeout(
                        () => reject(new Error("No recovery request to cancel")),
                        5000
                    );
                    timer.unref();
                }),
            ]);
            await click("Return to sign in");
            await see("Welcome back");
        } finally {
            service.limitManagementRequests = originalLimit;
            release();
        }
        await click("Forgot password?");
        await see("Registered email address");
        assert.equal(await evaluate(() => document.getElementById("verification-code")), null);

        await other.visit(origin + "/login");
        await login(email, originalPassword, other);
        await dashboard(other);
        await eventually(
            () => backend.connectedClientsFor(user._id) > 0,
            "Second browser did not connect"
        );
        const storage = () =>
            evaluate(() => ({
                session: { ...sessionStorage },
                local: { ...localStorage },
            }));
        const initialStorage = await storage();
        await fill("Registered email address", email);
        await click("Send verification code");
        await see("If an eligible account exists, a verification code will be sent.");
        const first = await receivedCode(email, "password-recovery");
        await see("Resend in");
        await paste(first === "000000" ? "000001" : "000000");
        await click("Verify code");
        await see("That code could not be verified.");
        await advance(11 * 60_000);
        await see("This code expired.");
        await click("Resend code");
        await eventually(() => sent.at(-1)?.otp !== first, "Resend did not replace the old code");
        const code = await receivedCode(email, "password-recovery");
        await paste(code.slice(0, 3) + " " + code.slice(3));
        await click("Verify code");
        await see("New password");
        assert.deepEqual(await storage(), initialStorage);
        assert.equal(await evaluate(() => sessionStorage.getItem("token")), null);
        assert.match(await evaluate(() => location.href), /\/forgot-password$/);
        await visit("/forgot-password");
        await see("Registered email address");
        assert.equal(await evaluate(() => document.body.innerText.includes("New password")), false);
        await fill("Registered email address", email);
        await advance(61000);
        await click("Send verification code");
        await see("If an eligible account exists, a verification code will be sent.");
        await paste(await receivedCode(email, "password-recovery"));
        await click("Verify code");
        await see("New password");
        await fill("New password", newPassword);
        await fill("Confirm password", originalPassword);
        await click("Reset password");
        await see("Passwords do not match.");
        await fill("Confirm password", newPassword);
        await click("Reset password");
        await see("Password reset. Sign in with your new password.");
        assert.equal(await evaluate(() => sessionStorage.getItem("token")), null);
        await see("Welcome back", other);
        await login(email, originalPassword);
        await see("Invalid Email or Password");
        await login(email, newPassword);
        await dashboard();

        await visit("/profile");
        await see("My profile");
        await click("Change email");
        await see("Current verified email");
        await fill("New email address", nextEmail);
        await fill("Current password", "incorrect");
        await click("Send verification code");
        await see("Current password is incorrect.");
        assert.equal(
            await evaluate(() =>
                [...document.querySelectorAll("input[type=password]")].some((input) => input.value)
            ),
            false
        );
        await click("Cancel email change");
        await click("Change email");
        await fill("New email address", email);
        await fill("Current password", newPassword);
        await click("Send verification code");
        await see("Enter a different email address.");
        await fill("New email address", nextEmail);
        await click("Send verification code");
        await see("Verification code");
        await paste(await receivedCode(nextEmail, "email-change"));
        await click("Confirm email change");
        await see("Email changed. Sign in with your new email address.");
        assert.equal(await evaluate(() => sessionStorage.getItem("token")), null);
        assert.equal(await evaluate(() => document.getElementById("email").value), nextEmail);
        await login(email, newPassword);
        await see("Invalid Email or Password");
        await login(nextEmail, newPassword);
        await dashboard();
        assert.ok(await User.exists({ _id: user._id, email: nextEmail }));
    });
});

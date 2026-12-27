import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createServer } from "vite";
import { eventually, openTestBrowser } from "./chrome.mjs";

const userId = "000000000000000000000001";
const teamId = "000000000000000000000002";
const projectId = "000000000000000000000003";
const owner = { _id: userId, name: "Theme fixture", email: "theme@example.test" };
const team = { _id: teamId, name: "Themed team", members: [owner], createdBy: owner };
const project = { _id: projectId, name: "Themed project", teams: [team], createdBy: owner };
const invitation = {
    _id: "pending-fixture",
    team,
    sender: owner,
    receiver: owner,
    status: "pending",
};
const linkedInvitation = { ...invitation, _id: "linked-fixture", status: "accepted" };
const payload = Buffer.from(
    JSON.stringify({ id: userId, exp: Math.floor(Date.now() / 1000) + 600 })
).toString("base64url");
const mockSession = "fixture." + payload + ".mock";

function respond(res, status, value) {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(value));
}

// This suite serves only in-memory fixture data and starts neither Express nor MongoDB.
test(
    "workspace theme switching, styling, and stalled request recovery",
    { timeout: 90_000 },
    async (t) => {
        const folder = await mkdtemp(join(tmpdir(), "devcollab-theme-"));
        const routes = new Map([
            ["GET /api/auth/me", owner],
            [
                "GET /api/config/auth",
                { emailVerificationEnabled: false, accountManagementEnabled: false },
            ],
            ["GET /api/teams", [team]],
            ["GET /api/projects", [project]],
            ["GET /api/invitations/pending", [invitation]],
            ["GET /api/invitations/linked-fixture", linkedInvitation],
            ["GET /api/notifications", { notifications: [], unreadCount: 0, total: 0, pages: 1 }],
        ]);
        const stalled = new Set();
        let pendingTeamCreate;
        let deleteCalls = 0;
        const server = await createServer({
            root: fileURLToPath(new URL("../", import.meta.url)),
            cacheDir: join(folder, "vite"),
            envDir: false,
            define: {
                "import.meta.env.VITE_API_URL": '"/api"',
                "import.meta.env.VITE_SOCKET_URL": "undefined",
            },
            plugins: [
                {
                    name: "theme-browser-fixtures",
                    configureServer(vite) {
                        vite.middlewares.use((req, res, next) => {
                            const path = new URL(req.url, "http://127.0.0.1").pathname;
                            if (path.startsWith("/socket.io")) return respond(res, 400, {});
                            if (!path.startsWith("/api/")) return next();
                            const key = req.method + " " + path;
                            if (stalled.has(key)) return;
                            if (key === "POST /api/teams") {
                                req.resume();
                                pendingTeamCreate = res;
                                return;
                            }
                            if (key === "DELETE /api/projects/" + projectId) {
                                deleteCalls += 1;
                                return respond(res, 200, {
                                    message: "Project deleted successfully",
                                });
                            }
                            if (routes.has(key)) return respond(res, 200, routes.get(key));
                            return respond(res, 404, { message: "Fixture route unavailable." });
                        });
                    },
                },
            ],
            server: { ws: false, host: "127.0.0.1", port: 0, strictPort: true },
        });
        t.after(async () => {
            pendingTeamCreate?.destroy();
            await server.close();
            await rm(folder, { recursive: true, force: true });
        });
        await server.listen();
        const origin = "http://127.0.0.1:" + server.httpServer.address().port;

        await t.test(
            "Teams, Invitations, confirmations and authentication share live theme tokens",
            async (browserTest) => {
                const browser = await openTestBrowser(browserTest, join(folder, "chrome"));
                const visit = (path) => browser.visit(origin + path);
                const see = (label) =>
                    eventually(
                        () =>
                            browser
                                .evaluate(
                                    (value) =>
                                        document.body?.innerText
                                            .toLowerCase()
                                            .includes(value.toLowerCase()),
                                    label
                                )
                                .catch(() => false),
                        "Missing text: " + label
                    );
                const click = (label) =>
                    browser.evaluate((value) => {
                        const button = [...document.querySelectorAll("button")].find(
                            (item) =>
                                (item.textContent.trim() === value ||
                                    item.getAttribute("aria-label") === value) &&
                                item.getClientRects().length > 0
                        );
                        if (!button || button.disabled) throw new Error("Button unavailable");
                        button.click();
                    }, label);
                const switchTheme = async (direction) => {
                    await click(direction);
                    await eventually(
                        () =>
                            browser.evaluate(
                                (value) => document.documentElement.dataset.direction === value,
                                direction
                            ),
                        "Theme did not update: " + direction
                    );
                };
                const surface = (selector) =>
                    browser.evaluate((value) => {
                        const target = document.querySelector(value);
                        const style = getComputedStyle(target);
                        const reference = document.createElement("span");
                        reference.style.backgroundColor = "var(--primary)";
                        target.append(reference);
                        const primary = getComputedStyle(reference).backgroundColor;
                        reference.remove();
                        return { background: style.backgroundColor, color: style.color, primary };
                    }, selector);

                // Measure rendered sRGB colors from the browser, including OKLCH theme tokens.
                const contrast = (selector, foreground, background) =>
                    browser.evaluate(
                        (query, fg, bg) => {
                            const style = getComputedStyle(document.querySelector(query));
                            const canvas = document.createElement("canvas");
                            canvas.width = canvas.height = 1;
                            const context = canvas.getContext("2d");
                            const luminance = (value) => {
                                context.clearRect(0, 0, 1, 1);
                                context.fillStyle = value;
                                context.fillRect(0, 0, 1, 1);
                                const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data]
                                    .slice(0, 3)
                                    .map((channel) => {
                                        const x = channel / 255;
                                        return x <= 0.04045
                                            ? x / 12.92
                                            : ((x + 0.055) / 1.055) ** 2.4;
                                    });
                                return 0.2126 * r + 0.7152 * g + 0.0722 * b;
                            };
                            const a = luminance(style[fg]);
                            const b = luminance(style[bg]);
                            return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
                        },
                        selector,
                        foreground,
                        background
                    );

                await visit("/login");
                await see("Welcome back");
                await browser.evaluate(
                    (token) => sessionStorage.setItem("token", token),
                    mockSession
                );
                await visit("/teams");
                await see("Themed team");
                assert.equal(
                    await browser.evaluate(
                        () => document.querySelector("main form button").disabled
                    ),
                    true
                );
                await browser.evaluate(() =>
                    document.querySelector('input[aria-label="Team name"]').focus()
                );
                await browser.typeText("New theme fixture");
                const primaryColors = new Set();
                for (const direction of ["graphite", "paper", "signal"]) {
                    await switchTheme(direction);
                    await eventually(async () => {
                        const colors = await surface("main form button");
                        return colors.background === colors.primary;
                    }, direction + " Create Team did not adopt the new background");
                    primaryColors.add((await surface("main form button")).background);
                    assert.ok(
                        (await contrast("main form button", "color", "backgroundColor")) >= 4.5,
                        direction + " button text contrast"
                    );
                    assert.ok(
                        (await contrast(
                            'input[aria-label="Team name"]',
                            "borderTopColor",
                            "backgroundColor"
                        )) >= 3,
                        direction + " input boundary contrast"
                    );
                }
                assert.equal(primaryColors.size, 3);
                const point = await browser.evaluate(() => {
                    const { x, y, width, height } = document
                        .querySelector("main form button")
                        .getBoundingClientRect();
                    return [x + width / 2, y + height / 2];
                });
                await browser.movePointer(...point);
                await eventually(async () => {
                    const { background, primary } = await surface("main form button");
                    return background !== primary;
                }, "Primary action did not respond to hover");
                await browser.movePointer(0, 0);
                await click("Create Team");
                await see("Creating...");
                assert.equal(
                    await browser.evaluate(
                        () => document.querySelector("main form button").disabled
                    ),
                    true
                );
                await eventually(
                    () => Boolean(pendingTeamCreate),
                    "Create team fixture was never called"
                );
                respond(pendingTeamCreate, 201, { name: "New theme fixture" });
                pendingTeamCreate = null;
                await see("Team created successfully!");

                await visit("/invitations?invitationId=linked-fixture");
                await see("Received invitations");
                await see("Linked invitation");
                await see("accepted");
                assert.equal(
                    await browser.evaluate(
                        () => document.querySelector("main form button").disabled
                    ),
                    true
                );
                for (const direction of ["graphite", "paper", "signal"]) {
                    await switchTheme(direction);
                    await eventually(async () => {
                        const colors = await surface("main article button:last-child");
                        return colors.background === colors.primary;
                    }, direction + " Accept did not adopt the new background");
                    assert.ok(
                        (await contrast(
                            "main article button:last-child",
                            "color",
                            "backgroundColor"
                        )) >= 4.5
                    );
                }
                await switchTheme("paper");
                const beforeReload = await browser.evaluate(() => performance.timeOrigin);
                await browser.reload();
                await eventually(
                    () =>
                        browser
                            .evaluate(
                                (previousDocument) =>
                                    performance.timeOrigin !== previousDocument &&
                                    document
                                        .querySelector('button[aria-pressed="true"]')
                                        ?.textContent.trim() === "paper",
                                beforeReload
                            )
                            .catch(() => false),
                    "The selected theme did not persist in the refreshed page"
                );
                await see("Received invitations");

                await browser.viewport(390, 844);
                await eventually(
                    () => browser.evaluate(() => innerWidth === 390),
                    "Mobile viewport did not apply"
                );
                await click("Open menu");
                await switchTheme("signal");
                await click("Close menu");
                await eventually(
                    () =>
                        browser.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
                    "Invitations overflow at phone width"
                );

                await visit("/projects");
                await see("Themed project");
                await click("Delete Themed project");
                await see("Only an empty project can be deleted.");
                assert.ok(
                    await browser.evaluate(() => {
                        const dialog = document.querySelector("dialog:modal");
                        return (
                            dialog &&
                            dialog.contains(document.activeElement) &&
                            document.activeElement.textContent.trim() === "Cancel"
                        );
                    })
                );
                await click("Cancel");
                assert.equal(
                    await browser.evaluate(() => Boolean(document.querySelector("dialog:modal"))),
                    false
                );
                assert.equal(deleteCalls, 0);
                await eventually(
                    () =>
                        browser.evaluate(
                            () => document.querySelector("dialog").childElementCount === 0
                        ),
                    "Cancel did not clear the confirmation"
                );
                await click("Delete Themed project");
                await see("Only an empty project can be deleted.");
                await click("Delete project");
                await see("Project deleted.");
                assert.equal(deleteCalls, 1);

                stalled.add("GET /api/teams");
                await visit("/teams");
                await see("Loading your teams...");
                await see("Unable to load your teams");
                await see("Failed to load teams.");
                const errorContrast = await contrast(
                    'main [role="alert"]',
                    "color",
                    "backgroundColor"
                );
                assert.ok(
                    errorContrast >= 4.5,
                    "Error text contrast was " + errorContrast.toFixed(2)
                );
                stalled.delete("GET /api/teams");
                await click("Try again");
                await see("Themed team");

                stalled.add("GET /api/invitations/pending");
                await visit("/invitations");
                await see("Loading invitations...");
                await see("Failed to load invitations.");
                assert.equal(
                    await browser.evaluate(() =>
                        document.body.innerText.includes("No pending invitations")
                    ),
                    false
                );
                stalled.delete("GET /api/invitations/pending");
                await click("Retry loading invitations");
                await see("Received invitations");

                await browser.viewport(1280, 900);
                await visit("/profile");
                await see("My profile");
                const noSidebarLogout = () =>
                    browser.evaluate(() =>
                        [...document.querySelectorAll("aside button")].every(
                            (button) =>
                                !/^log\s*out$/i.test(button.textContent.trim()) &&
                                !/^log\s*out$/i.test(
                                    button.getAttribute("aria-label") || button.title
                                )
                        )
                    );
                assert.ok(await noSidebarLogout());
                await click("Collapse sidebar");
                assert.ok(await noSidebarLogout());
                await click("Expand sidebar");
                assert.ok(
                    await browser.evaluate(() => {
                        const section = document.querySelector(
                            'section[aria-labelledby="profile-logout-title"]'
                        );
                        return (
                            section.previousElementSibling
                                .querySelector("h2")
                                .textContent.trim() === "Delete account"
                        );
                    })
                );

                const logoutButton = 'section[aria-labelledby="profile-logout-title"] button';
                for (const direction of ["graphite", "paper", "signal"]) {
                    await switchTheme(direction);
                    const colors = await surface(logoutButton);
                    assert.equal(colors.background, colors.primary);
                    assert.ok((await contrast(logoutButton, "color", "backgroundColor")) >= 4.5);
                }

                await browser.viewport(390, 844);
                await eventually(
                    () => browser.evaluate(() => innerWidth === 390),
                    "Profile mobile viewport did not apply"
                );
                await click("Open menu");
                assert.ok(await noSidebarLogout());
                await click("Close menu");
                await eventually(
                    () =>
                        browser.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
                    "Profile logout section overflows at phone width"
                );
                await click("Logout");
                await see("Welcome back");
                assert.equal(await browser.evaluate(() => sessionStorage.getItem("token")), null);
                assert.equal(
                    await browser.evaluate(() => document.documentElement.dataset.direction),
                    "signal"
                );
                const auth = await surface('main form button[type="submit"]');
                assert.equal(auth.background, auth.primary);
            }
        );
    }
);

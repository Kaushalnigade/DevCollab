import assert from "node:assert/strict";
import test from "node:test";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

import { createTestContext } from "../../backend/integration/support/testContext.js";
import {
    createProject,
    createReview,
    createTeam,
    registerAndLogin,
} from "../../backend/integration/support/fixtures.js";
import { startSocketTestServer } from "../../backend/integration/support/socketServer.js";
import { eventually, openTestBrowser } from "./chrome.mjs";

test(
    "Analytics dashboard filters, empty results and retry in Chrome",
    { timeout: 120000 },
    async (t) => {
        const context = await createTestContext();
        t.after(() => context.close());
        await context.connectDatabase();
        const backend = await startSocketTestServer(context.app, context.allowedOrigins);
        t.after(() => backend.close());

        const owner = await registerAndLogin(context.app, {
            name: "Analytics owner",
            email: "analytics-browser@example.test",
        });
        const team = await createTeam(context.app, owner, "Browser team");
        const emptyTeam = await createTeam(context.app, owner, "Team without reviews");
        const project = await createProject(context.app, owner, team._id, "Browser project");
        await createReview(context.app, owner, project._id, team._id);

        let rejecting = false;
        const vite = await createServer({
            root: fileURLToPath(new URL("../", import.meta.url)),
            envDir: false,
            define: {
                "import.meta.env.VITE_API_URL": '"/api"',
                "import.meta.env.VITE_SOCKET_URL": "undefined",
            },
            plugins: [
                {
                    name: "analytics-error-fixture",
                    configureServer(server) {
                        server.middlewares.use("/api/analytics", (_req, res, next) => {
                            if (!rejecting) return next();
                            res.writeHead(503, { "Content-Type": "application/json" }).end(
                                JSON.stringify({
                                    message: "Synthetic analytics failure.",
                                })
                            );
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

        await t.test("loads metrics and reapplies filters", async (browserTest) => {
            const browser = await openTestBrowser(
                browserTest,
                join(context.temporaryDirectory, "chrome-analytics")
            );
            const see = (label) =>
                eventually(
                    () =>
                        browser
                            .evaluate((value) => document.body?.innerText.includes(value), label)
                            .catch(() => false),
                    "Missing Analytics text: " + label
                );
            const click = (label) =>
                browser.evaluate((value) => {
                    const button = [...document.querySelectorAll("button")].find(
                        (item) => item.textContent.trim() === value
                    );
                    if (!button || button.disabled) throw new Error("Analytics button unavailable");
                    button.click();
                }, label);
            const reviewCount = () =>
                browser.evaluate(() => {
                    const heading = [...document.querySelectorAll("h2")].find(
                        (item) => item.textContent === "Code reviews"
                    );
                    return heading?.closest("section")?.querySelector("p")?.textContent;
                });

            await browser.visit(origin + "/login");
            await see("Welcome back");
            await browser.evaluate((token) => sessionStorage.setItem("token", token), owner.token);
            await browser.visit(origin + "/analytics");
            await see("Review status");
            assert.equal(await reviewCount(), "1");
            assert.ok(
                await browser.evaluate(() =>
                    [...document.querySelectorAll("form select option")].some(
                        (option) => option.textContent === "Browser project"
                    )
                )
            );

            await browser.viewport(390, 844);
            await eventually(
                () =>
                    browser.evaluate(() => {
                        const main = document.querySelector("main");
                        return (
                            innerWidth === 390 &&
                            getComputedStyle(main.parentElement).paddingLeft === "0px"
                        );
                    }),
                "Workspace sidebar did not finish adapting to phone width"
            );
            const overflow = await browser.evaluate(() => {
                const main = document.querySelector("main");
                const filter = main.querySelector("form");
                const right = main.getBoundingClientRect().right;
                return {
                    main: main.scrollWidth - main.clientWidth,
                    filter: filter.scrollWidth - filter.clientWidth,
                    outside: [...main.querySelectorAll("*")]
                        .filter(
                            (element) =>
                                element.getBoundingClientRect().right > right + 1 &&
                                getComputedStyle(element).position !== "absolute"
                        )
                        .slice(0, 8)
                        .map((element) => [
                            element.tagName,
                            element.className,
                            Math.round(element.getBoundingClientRect().right),
                        ]),
                };
            });
            assert.deepEqual(overflow, { main: 0, filter: 0, outside: [] });

            await browser.evaluate((id) => {
                const teamSelect = document.querySelector("form select");
                teamSelect.value = id;
                teamSelect.dispatchEvent(new Event("change", { bubbles: true }));
            }, emptyTeam._id);
            assert.equal(
                await browser.evaluate(
                    () => document.querySelectorAll("form select")[1].options.length
                ),
                1
            );
            await click("Apply filters");
            await see("No reviews created in this period.");
            assert.equal(await reviewCount(), "0");
            await see("No AI findings in this period.");

            rejecting = true;
            await click("Reset");
            await see("Synthetic analytics failure.");
            assert.equal(await reviewCount(), undefined);
            rejecting = false;
            await click("Retry");
            await see("Review status");
            assert.equal(await reviewCount(), "1");

            await browser.viewport(1280, 900);
            await browser.visit(origin + "/dashboard");
            await see("Workspace analytics");
            await browser.evaluate(() => {
                document
                    .querySelector('input[aria-label="Search reviews, files, teams, and people"]')
                    .focus();
            });
            await browser.typeText("Browser project");
            await eventually(
                () =>
                    browser.evaluate(() =>
                        [...document.querySelectorAll("header li button")].some((button) =>
                            button.textContent.includes("Browser project")
                        )
                    ),
                "The workspace search did not find the authorized project"
            );
            await browser.evaluate(() =>
                [...document.querySelectorAll("header li button")]
                    .find((button) => button.textContent.includes("Browser project"))
                    .click()
            );
            await eventually(
                () =>
                    browser.evaluate((id) => location.pathname === "/projects/" + id, project._id),
                "The workspace search did not open the project details"
            );
            await see("Browser project");

            await browser.visit(origin + "/projects");
            await eventually(
                () =>
                    browser.evaluate(() =>
                        Boolean(
                            document.querySelector('button[aria-label="Delete Browser project"]')
                        )
                    ),
                "The project owner could not see the delete control"
            );
        });
    }
);

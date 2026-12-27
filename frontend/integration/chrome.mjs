import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

export async function eventually(check, message) {
    const until = Date.now() + 15000;
    do {
        if (await check()) return;
        await delay(40);
    } while (Date.now() < until);
    assert.fail(message);
}

export async function openTestBrowser(t, profile) {
    const executable = process.env.DEVCOLLAB_TEST_CHROME;
    assert.ok(executable, "Set DEVCOLLAB_TEST_CHROME to an installed Chrome executable.");
    const processHandle = spawn(
        executable,
        [
            "--headless",
            "--window-size=1440,900",
            "--disable-background-networking",
            "--no-first-run",
            "--no-default-browser-check",
            "--no-proxy-server",
            "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
            "--remote-debugging-port=0",
            "--user-data-dir=" + profile,
            "about:blank",
        ],
        { stdio: "ignore", windowsHide: true }
    );
    let spawnError;
    processHandle.once("error", (error) => {
        spawnError = error;
    });
    let socket;
    t.after(async () => {
        if (socket?.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ id: 0, method: "Browser.close" }));
            socket.close();
        }
        if (processHandle.exitCode === null && processHandle.pid) {
            await Promise.race([
                new Promise((resolve) => processHandle.once("exit", resolve)),
                delay(2000),
            ]);
            if (processHandle.exitCode === null) processHandle.kill();
        }
    });

    let port;
    await eventually(async () => {
        if (spawnError) throw spawnError;
        const value = await readFile(join(profile, "DevToolsActivePort"), "utf8").catch(() => "");
        port = Number(value.split("\n")[0]);
        return port > 0;
    }, "Chrome did not open its local test connection");
    const targets = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
    const page = targets.find((target) => target.type === "page");
    assert.ok(page, "Chrome did not open a test page");
    socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
        socket.addEventListener("open", resolve, { once: true });
        socket.addEventListener("error", reject, { once: true });
    });
    let serial = 0;
    const call = (method, params) =>
        new Promise((resolve, reject) => {
            const id = ++serial;
            const listener = (event) => {
                const message = JSON.parse(event.data);
                if (message.id !== id) return;
                clearTimeout(timer);
                socket.removeEventListener("message", listener);
                if (message.error) reject(new Error(method + " failed in Chrome"));
                else resolve(message.result);
            };
            const timer = setTimeout(() => {
                socket.removeEventListener("message", listener);
                reject(new Error(method + " timed out in Chrome"));
            }, 8000);
            socket.addEventListener("message", listener);
            socket.send(JSON.stringify({ id, method, params }));
        });
    return {
        visit: (url) => call("Page.navigate", { url }),
        reload: () => call("Page.reload"),
        movePointer: (x, y) => call("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }),
        typeText: (value) => call("Input.insertText", { text: value }),
        viewport: (width, height) =>
            call("Emulation.setDeviceMetricsOverride", {
                width,
                height,
                deviceScaleFactor: 1,
                mobile: true,
            }),
        async evaluate(fn, ...args) {
            const result = await call("Runtime.evaluate", {
                expression: "(" + fn.toString() + ")(..." + JSON.stringify(args) + ")",
                awaitPromise: true,
                returnByValue: true,
            });
            if (result.exceptionDetails) throw new Error("Browser assertion could not run");
            return result.result.value;
        },
    };
}

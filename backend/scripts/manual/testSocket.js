"use strict";

const path = require("node:path");

require("dotenv").config({
    path: path.resolve(__dirname, "../../.env"),
});

const { io } = require("socket.io-client");

const requiredEnvironment = ["TEST_SOCKET_URL", "TEST_AUTH_TOKEN", "TEST_PROJECT_ID"];
const missingEnvironment = requiredEnvironment.filter((name) => !process.env[name]);

if (missingEnvironment.length > 0) {
    console.error(
        "Set these environment variables before running: " + missingEnvironment.join(", ")
    );
    process.exitCode = 1;
} else {
    const socket = io(process.env.TEST_SOCKET_URL, {
        auth: { token: process.env.TEST_AUTH_TOKEN },
    });
    const reviewId = process.env.TEST_REVIEW_ID;

    const observedEvents = [
        "newNotification",
        "newComment",
        "reviewStatusUpdated",
        "aiReviewCompleted",
        "fileUploaded",
    ];

    for (const eventName of observedEvents) {
        socket.on(eventName, (payload) => {
            console.log("Received " + eventName + ":", payload);
        });
    }

    socket.on("connect", () => {
        console.log("Connected to the configured Socket.IO server.");
        socket.emit("joinProject", process.env.TEST_PROJECT_ID);

        if (reviewId) {
            socket.emit("joinReview", reviewId);
        }
    });

    socket.on("connect_error", (error) => {
        console.error("Socket connection failed:", error.message);
    });

    socket.on("disconnect", (reason) => {
        console.log("Socket disconnected:", reason);
    });

    const durationMs = Number(process.env.TEST_SOCKET_DURATION_MS || 30000);
    if (!Number.isFinite(durationMs) || durationMs < 1000) {
        console.error("TEST_SOCKET_DURATION_MS must be a number of at least 1000.");
        socket.disconnect();
        process.exitCode = 1;
    } else {
        const timer = setTimeout(() => {
            socket.disconnect();
        }, durationMs);

        socket.on("disconnect", () => clearTimeout(timer));
        process.on("SIGINT", () => {
            clearTimeout(timer);
            socket.disconnect();
        });
    }
}

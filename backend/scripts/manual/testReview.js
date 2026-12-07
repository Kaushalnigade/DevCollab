"use strict";

const fs = require("node:fs");
const path = require("node:path");

require("dotenv").config({
    path: path.resolve(__dirname, "../../.env"),
});

const { reviewCode } = require("../../services/aiService");

const sampleCode = [
    "function calculateTotal(items) {",
    "    return items.reduce((total, item) => total + item.price, 0);",
    "}",
].join("\n");

async function main() {
    if (!process.env.GEMINI_API_KEY) {
        throw new Error("Set GEMINI_API_KEY in backend/.env before running this diagnostic.");
    }

    const sourcePath = process.argv[2];
    if (process.argv.length > 3) {
        throw new Error("Usage: node backend/scripts/manual/testReview.js [source-file]");
    }

    const code = sourcePath ? fs.readFileSync(path.resolve(sourcePath), "utf8") : sampleCode;
    const result = await reviewCode(code);

    console.log(JSON.stringify(result, null, 2));
}

if (require.main === module) {
    main().catch((error) => {
        console.error("Manual AI review diagnostic failed.");
        process.exitCode = 1;
    });
}

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const originalApiKey = process.env.GEMINI_API_KEY;
if (!originalApiKey) {
    process.env.GEMINI_API_KEY = "test-only-key";
}

const { readSourceCode, resolveSourcePath } = require("../services/aiService");

if (!originalApiKey) {
    delete process.env.GEMINI_API_KEY;
}

test("reads an uploaded source file when its stored path is absolute", (t) => {
    const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "devcollab-ai-review-"));
    t.after(() => fs.rmSync(temporaryDirectory, { recursive: true, force: true }));

    const sourcePath = path.join(temporaryDirectory, "sample.js");
    const sourceCode = "const answer = 42;\n";
    fs.writeFileSync(sourcePath, sourceCode, "utf8");

    assert.equal(resolveSourcePath(sourcePath), path.normalize(sourcePath));
    assert.equal(readSourceCode(sourcePath), sourceCode);
});

test("resolves legacy relative upload paths from the backend directory", () => {
    const relativePath = path.join("uploads", "legacy-source.js");
    const expectedPath = path.resolve(__dirname, "..", relativePath);

    assert.equal(resolveSourcePath(relativePath), expectedPath);
});

test("rejects missing or invalid source paths", () => {
    assert.throws(() => resolveSourcePath(""), /valid source file path is required/i);
    assert.throws(() => resolveSourcePath(null), /valid source file path is required/i);
});

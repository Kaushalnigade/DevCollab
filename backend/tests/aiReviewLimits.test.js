const test = require("node:test");
const assert = require("node:assert/strict");
const { countSourceLines, getAiReviewLimits } = require("../config/aiReviewLimits");

test("AI review limits default to 50 KB and 400 lines", () => {
    assert.deepEqual(getAiReviewLimits({}), {
        maxFileSizeKB: 50,
        maxFileSizeBytes: 50 * 1024,
        maxLines: 400,
    });
});

test("AI review limits can be configured using environment values", () => {
    assert.deepEqual(
        getAiReviewLimits({
            AI_REVIEW_MAX_FILE_SIZE_KB: "75",
            AI_REVIEW_MAX_LINES: "600",
        }),
        {
            maxFileSizeKB: 75,
            maxFileSizeBytes: 75 * 1024,
            maxLines: 600,
        }
    );
});

test("invalid AI review limits fall back to safe defaults", () => {
    assert.deepEqual(
        getAiReviewLimits({
            AI_REVIEW_MAX_FILE_SIZE_KB: "-1",
            AI_REVIEW_MAX_LINES: "not-a-number",
        }),
        {
            maxFileSizeKB: 50,
            maxFileSizeBytes: 50 * 1024,
            maxLines: 400,
        }
    );
});

test("source line counting handles LF, CRLF, empty files, and trailing newlines", () => {
    assert.equal(countSourceLines(""), 0);
    assert.equal(countSourceLines("one\ntwo"), 2);
    assert.equal(countSourceLines("one\ntwo\n"), 2);
    assert.equal(countSourceLines("one\r\ntwo\r\n"), 2);
});

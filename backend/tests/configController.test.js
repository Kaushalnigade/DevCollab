const test = require("node:test");
const assert = require("node:assert/strict");
const { getPublicAIReviewLimits } = require("../controllers/configController");

const createResponse = () => ({
    statusCode: null,
    body: null,
    status(code) {
        this.statusCode = code;
        return this;
    },
    json(body) {
        this.body = body;
        return this;
    },
});

test("public configuration exposes only AI review validation limits", (t) => {
    const previousSize = process.env.AI_REVIEW_MAX_FILE_SIZE_KB;
    const previousLines = process.env.AI_REVIEW_MAX_LINES;
    process.env.AI_REVIEW_MAX_FILE_SIZE_KB = "75";
    process.env.AI_REVIEW_MAX_LINES = "600";

    t.after(() => {
        if (previousSize === undefined) {
            delete process.env.AI_REVIEW_MAX_FILE_SIZE_KB;
        } else {
            process.env.AI_REVIEW_MAX_FILE_SIZE_KB = previousSize;
        }
        if (previousLines === undefined) {
            delete process.env.AI_REVIEW_MAX_LINES;
        } else {
            process.env.AI_REVIEW_MAX_LINES = previousLines;
        }
    });

    const response = createResponse();
    getPublicAIReviewLimits({}, response);

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.body, { maxFileSizeKB: 75, maxLines: 600 });
});

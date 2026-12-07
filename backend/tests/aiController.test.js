const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const File = require("../models/File");
const Review = require("../models/Review");
const AIReviewHistory = require("../models/AIReviewHistory");
const ReviewActivity = require("../models/ReviewActivity");

const originalApiKey = process.env.GEMINI_API_KEY;
if (!originalApiKey) {
    process.env.GEMINI_API_KEY = "test-only-key";
}
const aiService = require("../services/aiService");
if (!originalApiKey) {
    delete process.env.GEMINI_API_KEY;
}

const projectAccess = require("../utils/projectAccess");
const notifications = require("../utils/notifications");
const socket = require("../utils/socket");
const controllerPath = require.resolve("../controllers/aiController");

const createResponse = () => ({
    statusCode: 200,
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

const setupController = (t, options = {}) => {
    const projectId = new mongoose.Types.ObjectId();
    const reviewId = new mongoose.Types.ObjectId();
    const fileId = new mongoose.Types.ObjectId();
    const userId = new mongoose.Types.ObjectId();
    const lockCalls = [];

    const file = {
        _id: fileId,
        project: projectId,
        team: null,
        fileUrl: "uploads/source.js",
        originalName: "source.js",
    };
    const review = {
        _id: reviewId,
        project: projectId,
        team: null,
        title: "Review",
        aiReview: {},
        save: async () => {},
    };

    t.mock.method(File, "findById", async () => file);
    t.mock.method(Review, "findById", async () => review);
    t.mock.method(AIReviewHistory, "findOne", () => ({
        sort: async () => null,
    }));
    t.mock.method(AIReviewHistory, "create", async () => ({
        _id: new mongoose.Types.ObjectId(),
    }));
    t.mock.method(ReviewActivity, "create", async () => ({}));
    t.mock.method(projectAccess, "isProjectMember", async () => true);
    t.mock.method(notifications, "notifyProjectMembers", async () => ({}));
    t.mock.method(socket, "emitToReview", async () => ({}));
    t.mock.method(aiService, "getSourceFileSizeBytes", () => options.fileSizeBytes ?? 1024);
    t.mock.method(aiService, "readSourceCode", () => options.sourceCode ?? "const value = 1;");
    const reviewCodeMock = t.mock.method(aiService, "reviewCode", async () => {
        if (options.providerError) {
            throw options.providerError;
        }

        return { summary: "Reviewed", issues: [] };
    });
    const reviewLargeCodeMock = t.mock.method(aiService, "reviewLargeCode", async () => {
        if (options.providerError) {
            throw options.providerError;
        }

        return { summary: "Reviewed in chunks", issues: [] };
    });
    t.mock.method(File, "updateOne", async (filter, update) => {
        lockCalls.push({ filter, update });
        if (update.$set) {
            return { matchedCount: options.lockMatchedCount ?? 1 };
        }
        return { matchedCount: 1 };
    });

    delete require.cache[controllerPath];
    const controller = require(controllerPath);

    return {
        controller,
        fileId,
        reviewId,
        userId,
        lockCalls,
        reviewCodeMock,
        reviewLargeCodeMock,
    };
};

const runReviewRequest = async ({ controller, fileId, reviewId, userId }) => {
    const response = createResponse();
    await controller.reviewFileWithAI(
        {
            params: { fileId: String(fileId), reviewId: String(reviewId) },
            user: { _id: userId },
        },
        response
    );
    return response;
};

test("rejects files larger than the configured size before reading or calling Gemini", async (t) => {
    const context = setupController(t, { fileSizeBytes: 50 * 1024 + 1 });

    const response = await runReviewRequest(context);

    assert.equal(response.statusCode, 413);
    assert.match(response.body.message, /up to 50 KB/i);
    assert.equal(context.reviewCodeMock.mock.callCount(), 0);
    assert.equal(context.reviewLargeCodeMock.mock.callCount(), 0);
    assert.equal(context.lockCalls.length, 0);
});

test("rejects files over 400 lines before calling Gemini", async (t) => {
    const sourceCode = Array.from({ length: 401 }, () => "const value = 1;").join("\n");
    const context = setupController(t, { sourceCode });

    const response = await runReviewRequest(context);

    assert.equal(response.statusCode, 413);
    assert.match(response.body.message, /up to 400 lines/i);
    assert.equal(context.reviewCodeMock.mock.callCount(), 0);
    assert.equal(context.reviewLargeCodeMock.mock.callCount(), 0);
    assert.equal(context.lockCalls.length, 0);
});

test("allows a 50 KB, 400-line file and keeps existing chunked review behavior", async (t) => {
    const sourceCode = Array.from({ length: 400 }, () => "const value = 1;").join("\n");
    const context = setupController(t, {
        fileSizeBytes: 50 * 1024,
        sourceCode,
    });

    const response = await runReviewRequest(context);

    assert.equal(response.statusCode, 200);
    assert.equal(context.reviewCodeMock.mock.callCount(), 0);
    assert.equal(context.reviewLargeCodeMock.mock.callCount(), 1);
    assert.equal(context.lockCalls.length, 2);
    assert.equal(context.lockCalls[0].update.$set.aiReviewLockToken.length > 0, true);
    assert.deepEqual(Object.keys(context.lockCalls[1].update.$unset).sort(), [
        "aiReviewLockStartedAt",
        "aiReviewLockToken",
    ]);
});

test("rejects a duplicate request while the file review lock is active", async (t) => {
    const context = setupController(t, {
        lockMatchedCount: 0,
    });

    const response = await runReviewRequest(context);

    assert.equal(response.statusCode, 409);
    assert.match(response.body.message, /already running/i);
    assert.equal(context.reviewCodeMock.mock.callCount(), 0);
    assert.equal(context.lockCalls.length, 1);
});

test("returns friendly Gemini 429 and 503 errors and releases the review lock", async (t) => {
    await t.test("429 rate limit", async (subtest) => {
        subtest.mock.method(console, "error", () => {});
        const context = setupController(subtest, {
            providerError: Object.assign(new Error("quota"), { status: 429 }),
        });

        const response = await runReviewRequest(context);

        assert.equal(response.statusCode, 429);
        assert.match(response.body.message, /wait a moment/i);
        assert.equal(context.lockCalls.length, 2);
    });

    await t.test("503 temporary overload", async (subtest) => {
        subtest.mock.method(console, "error", () => {});
        const context = setupController(subtest, {
            providerError: Object.assign(new Error("unavailable"), { status: 503 }),
        });

        const response = await runReviewRequest(context);

        assert.equal(response.statusCode, 503);
        assert.match(response.body.message, /temporarily busy/i);
        assert.equal(context.lockCalls.length, 2);
    });
});

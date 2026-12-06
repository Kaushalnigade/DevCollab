import test from "node:test";
import assert from "node:assert/strict";
import { validateAiReviewFile } from "./aiReviewValidation.js";

const limits = { maxFileSizeKB: 50, maxLines: 400 };

const createSourceFile = (size, lines) => ({
  size,
  async text() {
    return Array.from(
      { length: lines },
      (_, index) => "const line" + index + " = true;"
    ).join("\n");
  },
});

test("150-line source file is accepted", async () => {
  const result = await validateAiReviewFile(
    createSourceFile(10 * 1024, 150),
    limits
  );
  assert.equal(result.status, "valid");
  assert.equal(result.lineCount, 150);
  assert.deepEqual(result.errors, []);
});

test("300-line source file is accepted", async () => {
  const result = await validateAiReviewFile(
    createSourceFile(20 * 1024, 300),
    limits
  );
  assert.equal(result.status, "valid");
  assert.equal(result.lineCount, 300);
});

test("450-line source file is rejected for AI review", async () => {
  const result = await validateAiReviewFile(
    createSourceFile(10 * 1024, 450),
    limits
  );
  assert.equal(result.status, "invalid");
  assert.match(result.errors[0], /450 lines.*maximum 400/i);
});

test("60 KB source file is rejected for AI review", async () => {
  const result = await validateAiReviewFile(
    createSourceFile(60 * 1024, 150),
    limits
  );
  assert.equal(result.status, "invalid");
  assert.match(result.errors[0], /60\.0 KB.*maximum 50 KB/i);
});

test("reports both file-level violations when a file exceeds both limits", async () => {
  const result = await validateAiReviewFile(
    createSourceFile(60 * 1024, 450),
    limits
  );
  assert.equal(result.errors.length, 2);
});

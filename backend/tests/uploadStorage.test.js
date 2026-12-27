const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { getUploadDirectory, resolveStoredUpload } = require("../config/uploadStorage");

test("production requires an existing absolute upload directory", (t) => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "devcollab-storage-"));
    t.after(() => fs.rmdirSync(directory));
    assert.throws(() => getUploadDirectory({ NODE_ENV: "production" }), /persistent upload/);
    assert.throws(() => getUploadDirectory({ UPLOAD_DIRECTORY: "uploads" }), /absolute path/);
    assert.throws(
        () =>
            getUploadDirectory({
                NODE_ENV: "production",
                UPLOAD_DIRECTORY: path.join(directory, "missing"),
            }),
        /persistent upload/
    );
    assert.equal(
        getUploadDirectory({ NODE_ENV: "production", UPLOAD_DIRECTORY: directory }),
        directory
    );
});

test("generated upload names stay inside the selected directory across host moves", () => {
    const directory = path.join(os.tmpdir(), "isolated-devcollab-storage");
    const expected = path.join(directory, "stored.js");
    assert.equal(
        resolveStoredUpload({ fileName: "stored.js", fileUrl: "D:\\old\\wrong.js" }, directory),
        expected
    );
    assert.equal(resolveStoredUpload({ fileUrl: "D:\\old\\stored.js" }, directory), expected);
    assert.equal(resolveStoredUpload({ fileUrl: "uploads/stored.js" }, directory), expected);
    assert.throws(
        () => resolveStoredUpload({ fileName: "../outside.js" }, directory),
        /stored upload name/
    );
    assert.throws(
        () => resolveStoredUpload({ fileName: "directory\\outside.js" }, directory),
        /stored upload name/
    );
});

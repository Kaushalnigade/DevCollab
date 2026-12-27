const fs = require("node:fs");
const path = require("node:path");

const defaultUploadDirectory = path.join(__dirname, "..", "uploads");

function getUploadDirectory(env = process.env) {
    const configured = env.UPLOAD_DIRECTORY;
    if (configured && !path.isAbsolute(configured)) {
        throw new Error("UPLOAD_DIRECTORY must be an absolute path.");
    }
    if (env.NODE_ENV === "production") {
        if (!configured || !fs.statSync(configured, { throwIfNoEntry: false })?.isDirectory()) {
            throw new Error("Production requires an existing persistent upload directory.");
        }
        fs.accessSync(configured, fs.constants.R_OK | fs.constants.W_OK | fs.constants.X_OK);
    }
    return configured || defaultUploadDirectory;
}

function resolveStoredUpload(file, directory = getUploadDirectory()) {
    // Use the generated name so old Windows or relative paths survive a host move.
    const name = file.fileName ?? path.posix.basename(file.fileUrl?.replaceAll("\\", "/") ?? "");
    if (typeof name !== "string" || !/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(name)) {
        throw new Error("Invalid stored upload name.");
    }
    return path.join(directory, name);
}

module.exports = { getUploadDirectory, resolveStoredUpload };

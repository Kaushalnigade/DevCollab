const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const { getUploadDirectory } = require("../config/uploadStorage");
const allowedExtensions = new Set([
    ".js",
    ".jsx",
    ".ts",
    ".tsx",
    ".py",
    ".java",
    ".go",
    ".json",
    ".c",
    ".cpp",
    ".cs",
    ".html",
    ".css",
    ".sql",
    ".php",
    ".rb",
    ".rs",
    ".swift",
    ".kt",
    ".sh",
    ".yaml",
    ".yml",
    ".md",
]);

const createUploadMiddleware = ({ uploadDirectory = getUploadDirectory() } = {}) => {
    if (!path.isAbsolute(uploadDirectory)) {
        throw new TypeError("Upload directory must be an absolute path");
    }

    fs.mkdirSync(uploadDirectory, { recursive: true });

    const storage = multer.diskStorage({
        destination: (_req, _file, callback) => callback(null, uploadDirectory),
        filename: (_req, file, callback) =>
            callback(
                null,
                `${crypto.randomUUID()}${path.extname(file.originalname).toLowerCase()}`
            ),
    });

    return multer({
        storage,
        limits: { fileSize: 1024 * 1024, files: 1, fields: 3, fieldSize: 1024 },
        fileFilter: (_req, file, callback) => {
            if (!allowedExtensions.has(path.extname(file.originalname).toLowerCase())) {
                return callback(new Error("Unsupported source file type"));
            }
            return callback(null, true);
        },
    });
};

module.exports = createUploadMiddleware;

const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const uploadDirectory = path.join(__dirname, "..", "uploads");
fs.mkdirSync(uploadDirectory, { recursive: true });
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
const storage = multer.diskStorage({
    destination: (_req, _file, callback) => callback(null, uploadDirectory),
    filename: (_req, file, callback) =>
        callback(null, `${crypto.randomUUID()}${path.extname(file.originalname).toLowerCase()}`),
});

module.exports = multer({
    storage,
    limits: { fileSize: 1024 * 1024 },
    fileFilter: (_req, file, callback) => {
        if (!allowedExtensions.has(path.extname(file.originalname).toLowerCase()))
            return callback(new Error("Unsupported source file type"));
        return callback(null, true);
    },
});

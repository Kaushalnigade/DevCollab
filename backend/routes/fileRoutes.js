const express = require("express");

const { protect } = require("../middleware/authMiddleware");
const createUploadMiddleware = require("../middleware/uploadMiddleware");
const {
    uploadFile,
    getProjectFiles,
    downloadFile,
    deleteFile,
} = require("../controllers/fileController");

const createFileRouter = ({ uploadMiddleware = createUploadMiddleware() } = {}) => {
    const router = express.Router();

    router.post("/upload", protect, uploadMiddleware.single("file"), uploadFile);
    router.get("/project/:projectId", protect, getProjectFiles);
    router.get("/download/:fileId", protect, downloadFile);
    router.delete("/:fileId", protect, deleteFile);

    return router;
};

module.exports = createFileRouter;

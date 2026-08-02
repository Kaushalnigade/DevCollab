const express = require("express");
const router = express.Router();

const { protect } = require("../middleware/authMiddleware");
const upload = require("../middleware/uploadMiddleware");

const {
  uploadFile,
  getProjectFiles,
  downloadFile,
  deleteFile,
} = require("../controllers/fileController");

router.post(
  "/upload",
  protect,
  upload.single("file"),
  uploadFile
);

router.get(
  "/project/:projectId",
  protect,
  getProjectFiles,
  downloadFile
);

router.get(
  "/download/:fileId",
  protect,
  downloadFile
);

router.delete(
  "/:fileId",
  protect,
  deleteFile
);

module.exports = router;
const express = require("express");
const router = express.Router();

const { protect } = require("../middleware/authMiddleware");
const upload = require("../middleware/uploadMiddleware");

const {
  uploadFile,
  getProjectFiles,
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
  getProjectFiles
);

module.exports = router;
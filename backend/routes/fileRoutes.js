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
  upload.any(),
  (req, res) => {
    console.log("Files:", req.files);
    console.log("Body:", req.body);

    res.json({
      files: req.files,
      body: req.body
    });
  }
);

router.get(
  "/project/:projectId",
  protect,
  getProjectFiles
);

module.exports = router;
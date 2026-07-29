const express = require("express");
const router = express.Router();

const { protect } = require("../middleware/authMiddleware");
const upload = require("../middleware/uploadMiddleware");
const { uploadFile } = require("../controllers/fileController");

router.post(
  "/upload",
  (req, res, next) => {
    console.log("Headers:", req.headers);
    next();
  },
  upload.single("file"),
  (req, res, next) => {
    console.log("After Multer req.file:", req.file);
    console.log("After Multer req.body:", req.body);
    next();
  },
  protect,
  uploadFile
);
module.exports = router;
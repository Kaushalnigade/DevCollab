const multer = require("multer");
const path = require("path");

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    console.log("📂 Multer Destination Called");
    cb(null, "uploads/");
  },

  filename: function (req, file, cb) {
    console.log("📄 File Received:", file.originalname);

    const uniqueName =
      Date.now() + "-" + Math.round(Math.random() * 1e9);

    cb(null, uniqueName + path.extname(file.originalname));
  },
});

const upload = multer({
  storage: storage,
});

module.exports = upload;
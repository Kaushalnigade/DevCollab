const express = require("express");

const {
    reviewFileWithAI,
} = require("../controllers/aiController");

const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.post(
    "/review/:fileId/:reviewId",
    protect,
    reviewFileWithAI
);

module.exports = router;
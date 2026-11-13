const express = require("express");
const { protect } = require("../middleware/authMiddleware");
const { reviewFileWithAI } = require("../controllers/aiController");

const router = express.Router();

router.post(
  "/files/:fileId/reviews/:reviewId",
  protect,
  reviewFileWithAI
);

module.exports = router;
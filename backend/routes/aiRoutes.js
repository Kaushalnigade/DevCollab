console.log("---> HELLO FROM AI ROUTES! <---");

const express = require("express");
const router = express.Router();
const { reviewFileWithAI } = require("../controllers/aiController");
const { protect } = require("../middleware/authMiddleware");

// The path MUST be exactly "/files/:fileId/reviews/:reviewId"
router.post("/files/:fileId/reviews/:reviewId", protect, reviewFileWithAI);

module.exports = router;
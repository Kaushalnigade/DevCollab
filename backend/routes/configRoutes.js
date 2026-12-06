const express = require("express");
const { getPublicAIReviewLimits } = require("../controllers/configController");

const router = express.Router();
router.get("/ai-review-limits", getPublicAIReviewLimits);

module.exports = router;

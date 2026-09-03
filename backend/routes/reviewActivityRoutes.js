const express = require("express");

const router = express.Router();

const { protect } = require("../middleware/authMiddleware");

const {
  getReviewActivity,
} = require("../controllers/reviewActivityController");

router.get("/:id/activity", protect, getReviewActivity);

module.exports = router;
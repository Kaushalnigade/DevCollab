const express = require("express");

const {
  createActivity,
} = require("../controllers/activityController");

const {
  protect,
} = require("../middleware/authMiddleware");

const router = express.Router();

router.post("/", protect, createActivity);

module.exports = router;
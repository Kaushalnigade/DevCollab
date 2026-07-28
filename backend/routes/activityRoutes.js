const express = require("express");

const {
  createActivity,
  getTeamActivities,
} = require("../controllers/activityController");

const {
  protect,
} = require("../middleware/authMiddleware");

const router = express.Router();

router.post("/", protect, createActivity);

router.get("/team/:teamId", protect, getTeamActivities);

module.exports = router;
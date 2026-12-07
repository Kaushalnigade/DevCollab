const express = require("express");

const {
    createActivity,
    getTeamActivities,
    getProjectActivities,
} = require("../controllers/activityController");

const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.post("/", protect, createActivity);

router.get("/team/:teamId", protect, getTeamActivities);

router.get("/project/:projectId", protect, getProjectActivities);

module.exports = router;

const express = require("express");

const {
  createTeam,
  getTeams,
  getTeamById,
  updateTeam,
  deleteTeam,
} = require("../controllers/teamController");

const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.post("/", protect, createTeam);

router.get("/", protect, getTeams);

router.get("/:id", protect, getTeamById);

router.patch("/:id", protect, updateTeam);

router.delete("/:id", protect, deleteTeam);

module.exports = router;
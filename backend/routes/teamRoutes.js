const express = require("express");

const {
    createTeam,
    getTeams,
    getTeamById,
    updateTeam,
    deleteTeam,
    addMember,
    removeMember,
} = require("../controllers/teamController");

const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.post("/", protect, createTeam);

router.get("/", protect, getTeams);

router.get("/:id", protect, getTeamById);

router.patch("/:id", protect, updateTeam);

router.delete("/:id", protect, deleteTeam);

router.post("/:id/members", protect, addMember);

router.delete("/:id/members/:memberId", protect, removeMember);

module.exports = router;

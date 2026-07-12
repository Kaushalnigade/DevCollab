const express = require("express");

const {
  sendInvitation,
  acceptInvitation,
  rejectInvitation,
  getPendingInvitations,
} = require("../controllers/invitationController");

const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.post("/", protect, sendInvitation);

router.get("/pending", protect, getPendingInvitations);

router.patch("/:id/accept", protect, acceptInvitation);

router.patch("/:id/reject", protect, rejectInvitation);

module.exports = router;
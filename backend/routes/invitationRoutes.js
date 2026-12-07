const express = require("express");

const {
    sendInvitation,
    acceptInvitation,
    rejectInvitation,
    getPendingInvitations,
    getInvitationById,
} = require("../controllers/invitationController");

const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.post("/", protect, sendInvitation);

router.get("/pending", protect, getPendingInvitations);

router.get("/:id", protect, getInvitationById);

router.patch("/:id/accept", protect, acceptInvitation);

router.patch("/:id/reject", protect, rejectInvitation);

module.exports = router;

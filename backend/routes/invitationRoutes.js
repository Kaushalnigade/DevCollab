const express = require("express");

const {
    sendInvitation,
    acceptInvitation,
} = require("../controllers/invitationController");

const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.post("/", protect, sendInvitation);

router.patch("/:id/accept", protect, acceptInvitation);

module.exports = router;
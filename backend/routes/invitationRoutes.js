const express = require("express");

const { sendInvitation } = require("../controllers/invitationController");

const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.post("/", protect, sendInvitation);

module.exports = router;
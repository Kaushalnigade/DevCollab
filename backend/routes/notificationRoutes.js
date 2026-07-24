const express = require("express");

const {
  createNotification,
  markNotificationAsRead,
} = require("../controllers/notificationController");

const {
  protect,
} = require("../middleware/authMiddleware");

const router = express.Router();

router.post("/", protect, createNotification);

router.patch("/:id/read", protect, markNotificationAsRead);

module.exports = router;
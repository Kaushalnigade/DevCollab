const express = require("express");

const {
  createNotification,
  markNotificationAsRead,
  getMyNotifications,
} = require("../controllers/notificationController");

const {
  protect,
} = require("../middleware/authMiddleware");

const router = express.Router();

router.post("/", protect, createNotification);

router.get("/", protect, getMyNotifications);

router.patch("/:id/read", protect, markNotificationAsRead);

module.exports = router;
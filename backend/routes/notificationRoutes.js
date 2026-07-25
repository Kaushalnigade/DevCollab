const express = require("express");

const {
  createNotification,
  markNotificationAsRead,
  getMyNotifications,
  markAllNotificationsAsRead,
  deleteNotification,
} = require("../controllers/notificationController");

const {
  protect,
} = require("../middleware/authMiddleware");

const router = express.Router();

router.post("/", protect, createNotification);

router.get("/", protect, getMyNotifications);

router.patch("/read-all", protect, markAllNotificationsAsRead);

router.patch("/:id/read", protect, markNotificationAsRead);

router.delete("/:id", protect, deleteNotification);

module.exports = router;
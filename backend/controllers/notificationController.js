const { getIO } = require("../utils/socket");

const Notification = require("../models/Notification");

const createNotification = async (req, res) => {
  try {

    const {
      recipient,
      type,
      message,
    } = req.body;

    const notification = await Notification.create({
      recipient,
      sender: req.user._id,
      type,
      message,
    });

    const io = getIO();

    io.to(recipient.toString()).emit(
      "newNotification",
      notification
    );

    res.status(201).json(notification);

  } catch (error) {

    res.status(500).json({
      message: error.message,
    });

  }
};

const markNotificationAsRead = async (req, res) => {
  try {
    const notification = await Notification.findById(req.params.id);

    if (!notification) {
      return res.status(404).json({
        message: "Notification not found",
      });
    }

    notification.isRead = true;

    await notification.save();

    res.status(200).json({
      message: "Notification marked as read",
      notification,
    });

  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

const getMyNotifications = async (req, res) => {
  try {
    const notifications = await Notification.find({
      recipient: req.user._id,
    })
      .populate("sender", "name email")
      .sort({ createdAt: -1 });

    res.status(200).json(notifications);

  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

const markAllNotificationsAsRead = async (req, res) => {
  try {
    await Notification.updateMany(
      {
        recipient: req.user._id,
        isRead: false,
      },
      {
        $set: {
          isRead: true,
        },
      }
    );

    res.status(200).json({
      message: "All notifications marked as read",
    });
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

const deleteNotification = async (req, res) => {
  try {
    const notification = await Notification.findById(req.params.id);

    if (!notification) {
      return res.status(404).json({
        message: "Notification not found",
      });
    }

    await Notification.findByIdAndDelete(req.params.id);

    res.status(200).json({
      message: "Notification deleted successfully",
    });
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

module.exports = {
  createNotification,
  markNotificationAsRead,
  getMyNotifications,
  markAllNotificationsAsRead,
  deleteNotification,
};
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

    res.status(201).json(notification);

  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

module.exports = {
  createNotification,
};
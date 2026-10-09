import { useEffect, useState } from "react";
import api from "../services/api";

function Notifications() {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {

    const handleMarkAsRead = async (notificationId) => {
  try {
    await api.patch(`/notifications/${notificationId}/read`);

    setNotifications((prevNotifications) =>
      prevNotifications.map((notification) =>
        notification._id === notificationId
          ? { ...notification, isRead: true }
          : notification
      )
    );
  } catch (error) {
    console.error(error);

    setError(
      error.response?.data?.message ||
        "Failed to mark notification as read"
    );
  }
};

    const fetchNotifications = async () => {
      try {
        const response = await api.get("/notifications");

        console.log("Notifications:", response.data);

        setNotifications(response.data);
      } catch (error) {
        console.error(error);

        setError(
          error.response?.data?.message ||
            "Failed to fetch notifications"
        );
      } finally {
        setLoading(false);
      }
    };

    fetchNotifications();
  }, []);

  if (loading) {
    return <p>Loading notifications...</p>;
  }

  if (error) {
    return <p className="text-red-600">{error}</p>;
  }

  return (
    <div>
      <h2 className="text-3xl font-bold">
        Notifications
      </h2>

      <div className="mt-6 space-y-3">
        {notifications.length === 0 ? (
          <p className="text-gray-500">
            No notifications.
          </p>
        ) : (
          notifications.map((notification) => (
            <div
              key={notification._id}
              className="rounded-lg border p-4"
            >
              <p className="font-medium">
                {notification.message}
              </p>
              {!notification.isRead && (
              <button
                type="button"
                onClick={() => handleMarkAsRead(notification._id)}
                className="mt-3 rounded bg-blue-600 px-3 py-1 text-sm text-white"
              >
                Mark as Read
              </button>
            )}

              <p className="mt-1 text-sm text-gray-500">
                {notification.createdAt}
              </p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default Notifications;
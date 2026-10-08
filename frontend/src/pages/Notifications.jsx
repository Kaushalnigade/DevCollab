import { useEffect, useState } from "react";
import api from "../services/api";

function Notifications() {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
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
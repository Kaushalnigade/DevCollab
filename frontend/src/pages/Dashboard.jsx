
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../services/api";

function Dashboard() {
  const [teams, setTeams] = useState([]);
  const [projects, setProjects] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        const [
          teamsResponse,
          projectsResponse,
          notificationsResponse,
        ] = await Promise.all([
          api.get("/teams"),
          api.get("/projects"),
          api.get("/notifications"),
      ]);

        setProjects(projectsResponse.data);
        setTeams(teamsResponse.data);
        setNotifications(notificationsResponse.data);
    const reviewResponses = await Promise.all(
      projectsResponse.data.map((project) =>
      api.get(`/reviews/project/${project._id}`)
      )
    );

    const allReviews = reviewResponses.flatMap(
      (response) => response.data
    );

    setReviews(allReviews);

      } catch (error) {
        console.error("Dashboard error:", error);
        setError(
          error.response?.data?.message ||
            "Failed to load dashboard data"
        );
      } finally {
        setLoading(false);
      }
    };

    fetchDashboardData();
  }, []);

  if (loading) {
    return <p>Loading dashboard...</p>;
  }

  if (error) {
    return <p className="text-red-600">{error}</p>;
  }

    const unreadNotifications = notifications.filter(
      (notification) => !notification.isRead
      ).length;
    const openReviews = reviews.filter(
      (review) => review.status === "Open"
    ).length;

  const approvedReviews = reviews.filter(
    (review) => review.status === "Approved"
  ).length;

  const changesRequestedReviews = reviews.filter(
    (review) => review.status === "Changes Requested"
  ).length;

  return (
    <div className="space-y-8">
      <section>
        
<div className="flex flex-wrap items-center justify-between gap-3">
  <h2 className="text-3xl font-bold">
    Dashboard
  </h2>

  <button
    type="button"
    onClick={() => window.location.reload()}
    className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700"
  >
    Refresh Dashboard
  </button>
</div>

        <p className="mt-2 text-[#CBD5E1]">
          Welcome to DevCollab! Here's your workspace overview.
        </p>
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        
        <div className="rounded-xl border bg-[#111C30] p-5 shadow-sm">
          <p className="text-sm text-[#A7B4CC]">
            Total Projects
          </p>
          <p className="mt-2 text-3xl font-bold">
            {projects.length}
          </p>
          <p className="mt-3 text-sm text-[#A7B4CC]">
            Projects across your teams
          </p>
        </div>
      <div className="rounded-xl border bg-[#111C30] p-5 shadow-sm">
        <p className="text-sm text-[#A7B4CC]">
          Total Reviews
      </p>
      <p className="mt-2 text-3xl font-bold">
        {reviews.length}
      </p>
      </div>

      <div className="rounded-xl border bg-[#111C30] p-5 shadow-sm">
        <p className="text-sm text-[#A7B4CC]">
        Open Reviews
        </p>
        <p className="mt-2 text-3xl font-bold">
          {openReviews}
        </p>
      </div>

      <div className="rounded-xl border bg-[#111C30] p-5 shadow-sm">
        <p className="text-sm text-[#A7B4CC]">
          Approved Reviews
        </p>
        <p className="mt-2 text-3xl font-bold">
          {approvedReviews}
        </p>
      </div>

      <div className="rounded-xl border bg-[#111C30] p-5 shadow-sm">
        <p className="text-sm text-[#A7B4CC]">
          Changes Requested
        </p>
        <p className="mt-2 text-3xl font-bold">
          {changesRequestedReviews}
        </p>
      </div>
        <div className="rounded-xl border bg-[#111C30] p-5 shadow-sm">
          <p className="text-sm text-[#A7B4CC]">
            My Teams
          </p>
          <p className="mt-2 text-3xl font-bold">
            {teams.length}
          </p>
          <Link
            to="/teams"
            className="mt-3 inline-block text-sm font-medium text-blue-600 hover:underline"
          >
            View teams →
          </Link>
        </div>

        <div className="rounded-xl border bg-[#111C30] p-5 shadow-sm">
          <p className="text-sm text-[#A7B4CC]">
            Total Notifications
          </p>
          <p className="mt-2 text-3xl font-bold">
            {notifications.length}
          </p>
          <Link
            to="/notifications"
            className="mt-3 inline-block text-sm font-medium text-blue-600 hover:underline"
          >
            View notifications →
          </Link>
        </div>

        <div className="rounded-xl border bg-[#111C30] p-5 shadow-sm">
          <p className="text-sm text-[#A7B4CC]">
            Unread Notifications
          </p>
          <p className="mt-2 text-3xl font-bold">
            {unreadNotifications}
          </p>
          <p className="mt-3 text-sm text-[#A7B4CC]">
            Notifications that need your attention
          </p>
        </div>
      </section>

      <section>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-xl font-bold">
            My Teams
          </h3>
          <Link
            to="/teams"
            className="text-sm font-medium text-blue-600 hover:underline"
          >
            View all
          </Link>
        </div>

        {teams.length === 0 ? (
          <div className="rounded-xl border border-dashed p-6 text-center">
            <p className="text-[#CBD5E1]">
              You haven't joined any teams yet.
            </p>
            <Link
              to="/teams"
              className="mt-3 inline-block font-medium text-blue-600 hover:underline"
            >
              Create or view teams
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {teams.slice(0, 4).map((team) => (
              <Link
                key={team._id}
                to={`/teams/${team._id}`}
                className="rounded-xl border bg-[#111C30] p-5 transition hover:bg-gray-50"
              >
                <h4 className="font-semibold">
                  {team.name}
                </h4>
                <p className="mt-2 text-sm text-blue-600">
                  Open team →
                </p>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section>
        <h3 className="mb-4 text-xl font-bold">
          Recent Notifications
        </h3>

        {notifications.length === 0 ? (
          <p className="rounded-xl border p-5 text-[#A7B4CC]">
            No notifications yet.
          </p>
        ) : (
          <div className="space-y-3">
            {notifications.slice(0, 3).map((notification) => (
              <div
                key={notification._id}
                className={`rounded-lg border p-4 ${
                  notification.isRead
                    ? "bg-[#111C30]"
                    : "border-blue-300 bg-blue-50"
                }`}
              >
                <p className="font-medium">
                  {notification.message}
                </p>
                <p className="mt-1 text-sm text-[#A7B4CC]">
                  {new Date(notification.createdAt).toLocaleString()}
                </p>
              </div>
            ))}
          </div>
        )}

        <Link
          to="/notifications"
          className="mt-4 inline-block text-sm font-medium text-blue-600 hover:underline"
        >
          Manage notifications →
        </Link>
    </section>
<section>
  <h3 className="mb-4 text-xl font-bold">
    Recent Code Reviews
  </h3>
  {reviews.length === 0 ? (
    <p className="rounded-xl border p-5 text-[#A7B4CC]">
      No code reviews yet.
    </p>
  ) : (
    <div className="space-y-3">
      {[...reviews]
        .sort(
          (a, b) =>
            new Date(b.createdAt) - new Date(a.createdAt)
        )
        .slice(0, 5)
        .map((review) => (
          <Link
            key={review._id}
            to={`/reviews/${review._id}`}
            className="block rounded-xl border bg-[#111C30] p-4 transition hover:border-blue-400 hover:bg-gray-50 cursor-pointer"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-semibold">
                {review.title}
              </h4>

              <span className="rounded-full bg-gray-100 px-3 py-1 text-sm">
                {review.status}
              </span>
            </div>

            <p className="mt-2 text-sm text-[#CBD5E1]">
              {review.description}
            </p>

            <p className="mt-2 text-xs text-[#A7B4CC]">
              Created{" "}
              {new Date(review.createdAt).toLocaleString()}
            </p>
          </Link>
        ))}
    </div>
  )}
</section>

    </div>
  );
}

export default Dashboard;
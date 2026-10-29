import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  Bell,
  CheckCircle2,
  Clock3,
  FolderKanban,
  GitPullRequest,
  Users,
  ArrowUpRight,
  RefreshCw,
  Inbox,
} from "lucide-react";
import { motion } from "motion/react";
import api from "../services/api";

const cardStyles = {
  indigo: {
    icon: "bg-[var(--color-brand-50)] text-[var(--color-brand-700)]",
    border: "border-[var(--color-border-subtle)]",
  },
  cyan: {
    icon: "bg-[var(--color-brand-50)] text-[var(--color-brand-700)]",
    border: "border-[var(--color-border-subtle)]",
  },
  violet: {
    icon: "bg-[var(--color-brand-50)] text-[var(--color-brand-700)]",
    border: "border-[var(--color-border-subtle)]",
  },
  amber: {
    icon: "bg-[var(--color-brand-50)] text-[var(--color-brand-700)]",
    border: "border-[var(--color-border-subtle)]",
  },
};

function getStatusStyle(status) {
  switch (status) {
    case "Approved":
      return "border-green-200 bg-green-50 text-green-700";

    case "Changes Requested":
      return "border-amber-200 bg-amber-50 text-amber-700";

    case "Open":
    default:
      return "border-[var(--color-brand-200)] bg-[var(--color-brand-50)] text-[var(--color-brand-700)]";
  }
}

function formatDate(date) {
  if (!date) return "Date unavailable";

  const parsedDate = new Date(date);

  if (Number.isNaN(parsedDate.getTime())) {
    return "Date unavailable";
  }

  return parsedDate.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function Dashboard() {
  const [teams, setTeams] = useState([]);
  const [projects, setProjects] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const fetchDashboardData = async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError("");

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

      const teamsData = teamsResponse.data;
      const projectsData = projectsResponse.data;
      const notificationsData = notificationsResponse.data;

      const reviewResponses = await Promise.all(
        projectsData.map((project) =>
          api.get(`/reviews/project/${project._id}`)
        )
      );

      const allReviews = reviewResponses.flatMap(
        (response) => response.data
      );

      setTeams(teamsData);
      setProjects(projectsData);
      setNotifications(notificationsData);
      setReviews(allReviews);
    } catch (err) {
      console.error("Dashboard error:", err);
      setError(
        err.response?.data?.message ||
          "Unable to load dashboard data. Please try again."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
  let cancelled = false;

  const loadDashboard = async () => {
    setError("");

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

      const teamsData = teamsResponse.data;
      const projectsData = projectsResponse.data;
      const notificationsData = notificationsResponse.data;

      const reviewResponses = await Promise.all(
        projectsData.map((project) =>
          api.get(`/reviews/project/${project._id}`)
        )
      );

      const allReviews = reviewResponses.flatMap(
        (response) => response.data
      );

      if (cancelled) return;

      setTeams(teamsData);
      setProjects(projectsData);
      setNotifications(notificationsData);
      setReviews(allReviews);
    } catch (err) {
      if (cancelled) return;

      console.error("Dashboard error:", err);

      setError(
        err.response?.data?.message ||
          "Unable to load dashboard data. Please try again."
      );
    } finally {
      if (!cancelled) {
        setLoading(false);
      }
    }
  };

  loadDashboard();

  return () => {
    cancelled = true;
  };
}, []);

  const unreadNotifications = notifications.filter(
    (notification) => !notification.isRead
  ).length;

  const openReviews = reviews.filter(
    (review) => review.status === "Open"
  ).length;

  const approvedReviews = reviews.filter(
    (review) => review.status === "Approved"
  ).length;

  const stats = [
    {
      label: "Open reviews",
      value: openReviews,
      description: "Reviews awaiting a decision",
      icon: GitPullRequest,
      style: cardStyles.indigo,
      iconColor: "indigo",
    },
    {
      label: "Approved reviews",
      value: approvedReviews,
      description: "Reviews marked as approved",
      icon: CheckCircle2,
      style: cardStyles.cyan,
      iconColor: "cyan",
    },
    {
      label: "My teams",
      value: teams.length,
      description: "Your team workspaces",
      icon: Users,
      style: cardStyles.violet,
      iconColor: "violet",
    },
    {
      label: "Unread notifications",
      value: unreadNotifications,
      description: "Notifications to catch up on",
      icon: Bell,
      style: cardStyles.amber,
      iconColor: "amber",
    },
  ];

  const recentReviews = [...reviews]
    .sort(
      (a, b) =>
        new Date(b.createdAt || 0) -
        new Date(a.createdAt || 0)
    )
    .slice(0, 5);

  const recentNotifications = [...notifications]
    .sort(
      (a, b) =>
        new Date(b.createdAt || 0) -
        new Date(a.createdAt || 0)
    )
    .slice(0, 5);

  if (loading) {
    return (
      <div className="flex min-h-64 items-center justify-center gap-3 text-[var(--color-text-secondary)]">
        <RefreshCw size={20} className="animate-spin" />
        Loading your workspace...
      </div>
    );
  }

  if (error && teams.length === 0 &&
      projects.length === 0 &&
      notifications.length === 0 &&
      reviews.length === 0) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6">
        <h2 className="text-lg font-semibold text-red-700">
          Dashboard unavailable
        </h2>
        <p className="mt-2 text-sm text-red-700">{error}</p>
        <button
          type="button"
          onClick={() => fetchDashboardData(true)}
          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#007F79] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#006963]"
        >
          <RefreshCw size={16} />
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Welcome section */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center"
      >
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-[var(--color-brand-700)]">
            <Activity size={15} />
            Workspace overview
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--color-text-primary)] sm:text-3xl">
            Welcome back!
          </h1>
          <p className="mt-2 text-sm text-[var(--color-text-secondary)] sm:text-base">
            Here's what's happening across your DevCollab workspace.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchDashboardData(true)}
          disabled={refreshing}
          className="inline-flex w-fit items-center justify-center gap-2 rounded-xl border border-[var(--color-brand-600)] bg-[#007F79] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#006963] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw
            size={16}
            className={refreshing ? "animate-spin" : ""}
          />
          Refresh
        </button>
      </motion.section>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-4 text-sm text-amber-200"
        >
          Some dashboard data may be out of date: {error}
        </div>
      )}

      {/* Statistics */}
      <section
        aria-label="Workspace statistics"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {stats.map((stat, index) => {
          const Icon = stat.icon;

          return (
            <motion.article
              key={stat.label}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: index * 0.06 }}
              className={`group rounded-2xl border ${stat.style.border} bg-[var(--color-surface)] p-5 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-[var(--color-text-secondary)]">
                    {stat.label}
                  </p>
                  <p className="mt-3 text-3xl font-bold tracking-tight text-[var(--color-text-primary)]">
                    {stat.value}
                  </p>
                </div>

                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${stat.style.icon} transition duration-200 group-hover:scale-105`}
                >
                  <Icon size={21} strokeWidth={1.8} />
                </div>
              </div>

              <p className="mt-4 text-xs text-[var(--color-text-secondary)]">
                {stat.description}
              </p>
            </motion.article>
          );
        })}
      </section>

      {/* Main content */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(300px,1fr)]">
        {/* Recent reviews */}
        <div className="min-w-0 overflow-hidden rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] shadow-sm">
          <div className="flex items-center justify-between gap-3 border-b border-[var(--color-border-subtle)] px-5 py-4 sm:px-6">
            <div>
              <h2 className="font-semibold text-[var(--color-text-primary)]">
                Recent code reviews
              </h2>
              <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
                Your latest review activity
              </p>
            </div>

            <span className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-page)] px-2.5 py-1 text-xs text-[var(--color-text-secondary)]">
              {reviews.length} total
            </span>
          </div>

          {recentReviews.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--color-brand-50)] text-[var(--color-brand-700)]">
                <GitPullRequest size={23} />
              </div>
              <p className="mt-4 font-medium text-[var(--color-text-primary)]">
                No code reviews yet
              </p>
              <p className="mt-1 max-w-xs text-sm text-[var(--color-text-secondary)]">
                Reviews associated with your projects will appear here.
              </p>
              <Link
                to="/teams"
                className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-[var(--color-brand-700)] hover:text-[var(--color-brand-900)]"
              >
                Explore your teams <ArrowUpRight size={15} />
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-[var(--color-border-subtle)]">
              {recentReviews.map((review) => (
                <Link
                  key={review._id}
                  to={`/reviews/${review._id}`}
                  className="group block px-5 py-4 transition hover:bg-[var(--color-brand-50)] sm:px-6"
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--color-brand-50)] text-[var(--color-brand-700)]">
                      <GitPullRequest size={19} />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="break-words font-medium text-[var(--color-text-primary)] transition group-hover:text-[var(--color-brand-700)]">
                          {review.title || "Untitled review"}
                        </h3>

                        <span
                          className={`rounded-full border px-2.5 py-1 text-xs font-medium ${getStatusStyle(review.status)}`}
                        >
                          {review.status || "Open"}
                        </span>
                      </div>

                      <p className="mt-1 line-clamp-2 text-sm leading-6 text-[var(--color-text-secondary)]">
                        {review.description || "No description provided."}
                      </p>

                      <div className="mt-3 flex items-center gap-2 text-xs text-[var(--color-text-secondary)]">
                        <Clock3 size={13} />
                        {formatDate(review.createdAt)}
                      </div>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}

          {recentReviews.length > 0 && (
            <div className="border-t border-[var(--color-border-subtle)] px-5 py-3 sm:px-6">
              <p className="text-xs text-[var(--color-text-secondary)]">
                Select a review to open its details and comments.
              </p>
            </div>
          )}
        </div>

        {/* Recent notifications */}
        <div className="min-w-0 overflow-hidden rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] shadow-sm">
          <div className="flex items-center justify-between gap-3 border-b border-[var(--color-border-subtle)] px-5 py-4">
            <div>
              <h2 className="font-semibold text-[var(--color-text-primary)]">
                Recent activity
              </h2>
              <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
                Latest notifications from your workspace
              </p>
            </div>

            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--color-brand-50)] text-[var(--color-brand-700)]">
              <Bell size={18} />
            </div>
          </div>

          {recentNotifications.length === 0 ? (
            <div className="flex flex-col items-center px-5 py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--color-brand-50)] text-[var(--color-brand-700)]">
                <Inbox size={23} />
              </div>
              <p className="mt-4 font-medium text-[var(--color-text-primary)]">
                You're all caught up
              </p>
              <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
                New notifications will appear here when available.
              </p>
            </div>
          ) : (
              <div className="divide-y divide-[var(--color-border-subtle)]">
              {recentNotifications.map((notification) => (
                <div
                  key={notification._id}
                  className="flex gap-3 px-5 py-4 transition hover:bg-[var(--color-brand-50)]"
                >
                  <div
                    className={`mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                      notification.isRead
                        ? "bg-slate-500/10 text-slate-400"
                        : "bg-cyan-500/10 text-cyan-300"
                    }`}
                  >
                    <Bell size={16} />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="break-words text-sm leading-6 text-[var(--color-text-primary)]">  
                        {notification.message || "New notification"}
                      </p>

                      {!notification.isRead && (
                        <span
                          className="mt-2 h-2 w-2 shrink-0 rounded-full bg-cyan-300"
                          aria-label="Unread"
                          title="Unread"
                        />
                      )}
                    </div>

                    <p className="mt-2 text-xs text-[var(--color-text-secondary)]">
                      {formatDate(notification.createdAt)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="border-t border-[var(--color-border-subtle)] px-5 py-4">
            <Link
              to="/notifications"
              className="inline-flex items-center gap-2 text-sm font-medium text-[var(--color-brand-700)] transition hover:text-[var(--color-brand-900)]"
            >
              View all notifications
              <ArrowUpRight size={15} />
            </Link>
          </div>
        </div>
      </section>

      {/* Workspace shortcuts */}
      <section>
        <div className="mb-4">
          <h2 className="font-semibold text-[var(--color-text-primary)]">
            Your workspace
          </h2>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
            Continue working with your teams and projects.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Link
            to="/teams"
            className="group flex items-center gap-4 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5 shadow-sm transition hover:border-[var(--color-brand-200)] hover:shadow-md"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-violet-500/10 text-violet-300">
              <FolderKanban size={22} />
            </div>

            <div className="min-w-0 flex-1">
              <h3 className="font-medium text-slate-100">
                Teams & projects
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                {projects.length} projects across {teams.length} teams
              </p>
            </div>

            <ArrowUpRight
              size={18}
              className="shrink-0 text-slate-500 transition group-hover:text-indigo-300"
            />
          </Link>

          <Link
            to="/notifications"
            className="group flex items-center gap-4 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5 shadow-sm transition hover:border-[var(--color-brand-200)] hover:shadow-md"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--color-brand-50)] text-[var(--color-brand-700)]">
              <Bell size={22} />
            </div>

            <div className="min-w-0 flex-1">
              <h3 className="font-medium text-[var(--color-text-primary)]">
                Notifications
              </h3>
              <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
                {unreadNotifications} unread notifications
              </p>
            </div>

            <ArrowUpRight
              size={18}
              className="shrink-0 text-[var(--color-text-secondary)] transition group-hover:text-[var(--color-brand-700)]"
            />
          </Link>
        </div>
      </section>
    </div>
  );
}

export default Dashboard;

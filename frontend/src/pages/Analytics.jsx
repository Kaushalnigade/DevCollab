import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Clock3,
  FolderKanban,
  GitPullRequest,
  RefreshCw,
  Users,
  XCircle,
} from "lucide-react";
import { motion } from "motion/react";
import { Link } from "react-router-dom";
import api from "../services/api";

const cardStyles = {
  icon: "bg-[var(--color-brand-50)] text-[var(--color-brand-700)]",
  border: "border-[var(--color-border-subtle)]",
};

function formatDate(date) {
  if (!date) return "Date unavailable";

  const parsedDate = new Date(date);

  if (Number.isNaN(parsedDate.getTime())) {
    return "Date unavailable";
  }

  return parsedDate.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function getStatusStyle(status) {
  switch (status) {
    case "Approved":
      return "bg-green-50 text-green-700 border-green-200";

    case "Changes Requested":
      return "bg-amber-50 text-amber-700 border-amber-200";

    case "Open":
      return "bg-[var(--color-brand-50)] text-[var(--color-brand-700)] border-[var(--color-brand-200)]";

    default:
      return "bg-gray-100 text-gray-700 border-gray-200";
  }
}

function Analytics() {
  const [teams, setTeams] = useState([]);
  const [projects, setProjects] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const fetchAnalytics = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError("");

    try {
      const [teamsResponse, projectsResponse] = await Promise.all([
        api.get("/teams"),
        api.get("/projects"),
      ]);

      const teamsData = teamsResponse.data;
      const projectsData = projectsResponse.data;

      if (!Array.isArray(teamsData) || !Array.isArray(projectsData)) {
        throw new Error(
          "The teams or projects API returned an unexpected response."
        );
      }

      const reviewResponses = await Promise.all(
        projectsData.map((project) =>
          api.get(`/reviews/project/${project._id}`)
        )
      );

      const reviewsData = reviewResponses.flatMap((response) => {
        if (!Array.isArray(response.data)) {
          throw new Error("The reviews API returned an unexpected response.");
        }

        return response.data;
      });

      setTeams(teamsData);
      setProjects(projectsData);
      setReviews(reviewsData);
    } catch (err) {
      console.error("Analytics error:", err);

      setError(
        err.response?.data?.message ||
          err.message ||
          "Unable to load analytics. Please try again."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const timeoutID = setTimeout(() => {
    fetchAnalytics();
  },0);
  
  return () => clearTimeout(timeoutID);
  }, [fetchAnalytics]);


  const openReviews = reviews.filter(
    (review) => review.status === "Open"
  ).length;

  const approvedReviews = reviews.filter(
    (review) => review.status === "Approved"
  ).length;

  const changesRequested = reviews.filter(
    (review) => review.status === "Changes Requested"
  ).length;

  const totalReviews = reviews.length;

  const stats = [
    {
      label: "Total teams",
      value: teams.length,
      description: "Your team workspaces",
      icon: Users,
    },
    {
      label: "Total projects",
      value: projects.length,
      description: "Projects across your workspace",
      icon: FolderKanban,
    },
    {
      label: "Total reviews",
      value: totalReviews,
      description: "Reviews across your projects",
      icon: GitPullRequest,
    },
    {
      label: "Approved reviews",
      value: approvedReviews,
      description: "Reviews marked as approved",
      icon: CheckCircle2,
    },
  ];

  const reviewStatuses = [
    {
      label: "Open",
      count: openReviews,
      barClass: "bg-[var(--color-brand-600)]",
      dotClass: "bg-[var(--color-brand-600)]",
    },
    {
      label: "Approved",
      count: approvedReviews,
      barClass: "bg-green-600",
      dotClass: "bg-green-600",
    },
    {
      label: "Changes Requested",
      count: changesRequested,
      barClass: "bg-amber-500",
      dotClass: "bg-amber-500",
    },
  ];

  const recentReviews = [...reviews]
    .sort(
      (a, b) =>
        new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
    )
    .slice(0, 6);

  if (loading) {
    return (
      <div className="flex min-h-64 items-center justify-center gap-3 text-[var(--color-text-secondary)]">
        <RefreshCw size={20} className="animate-spin" />
        Loading analytics...
      </div>
    );
  }

  if (error && teams.length === 0 && projects.length === 0 && reviews.length === 0) {
    return (
      <div
        role="alert"
        className="rounded-2xl border border-red-200 bg-red-50 p-6"
      >
        <h2 className="text-lg font-semibold text-red-700">
          Analytics unavailable
        </h2>

        <p className="mt-2 text-sm text-red-700">{error}</p>

        <button
          type="button"
          onClick={() => fetchAnalytics(true)}
          disabled={refreshing}
          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#007F79] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#006963] disabled:opacity-60"
        >
          <RefreshCw
            size={16}
            className={refreshing ? "animate-spin" : ""}
          />
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Page heading */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center"
      >
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-[var(--color-brand-700)]">
            <Activity size={15} />
            Workspace insights
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-[var(--color-text-primary)] sm:text-3xl">
            Analytics
          </h1>

          <p className="mt-2 text-sm text-[var(--color-text-secondary)] sm:text-base">
            Understand your teams, projects, and code review activity.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchAnalytics(true)}
          disabled={refreshing}
          className="inline-flex w-fit items-center justify-center gap-2 rounded-xl bg-[#007F79] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#006963] disabled:cursor-not-allowed disabled:opacity-60"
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
          className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-800"
        >
          Some analytics data may be out of date: {error}
        </div>
      )}

      {/* Summary cards */}
      <section
        aria-label="Analytics summary"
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
              className={`rounded-2xl border ${cardStyles.border} bg-[var(--color-surface)] p-5 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md`}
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
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${cardStyles.icon}`}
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

      {/* Review status analytics */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5 shadow-sm sm:p-6">
          <div className="flex items-center gap-3">
            <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${cardStyles.icon}`}>
              <BarChart3 size={21} />
            </div>

            <div>
              <h2 className="font-bold text-[var(--color-text-primary)]">
                Review status
              </h2>

              <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
                Distribution of your code reviews
              </p>
            </div>
          </div>

          <div className="mt-7 space-y-6">
            {reviewStatuses.map((status) => {
              const percentage =
                totalReviews > 0
                  ? (status.count / totalReviews) * 100
                  : 0;

              return (
                <div key={status.label}>
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${status.dotClass}`}
                      />

                      <span className="text-sm font-medium text-[var(--color-text-primary)]">
                        {status.label}
                      </span>
                    </div>

                    <span className="text-sm text-[var(--color-text-secondary)]">
                      {status.count} ({Math.round(percentage)}%)
                    </span>
                  </div>

                  <div
                    className="h-2.5 overflow-hidden rounded-full bg-gray-100"
                    role="progressbar"
                    aria-label={`${status.label} reviews`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(percentage)}
                  >
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${status.barClass}`}
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                </div>
              );
            })}

            {totalReviews === 0 && (
              <p className="py-3 text-center text-sm text-[var(--color-text-secondary)]">
                No review data is available yet.
              </p>
            )}
          </div>

          <div className="mt-7 flex items-center justify-between border-t border-[var(--color-border-subtle)] pt-4">
            <span className="text-sm text-[var(--color-text-secondary)]">
              Total reviews
            </span>

            <span className="text-lg font-bold text-[var(--color-text-primary)]">
              {totalReviews}
            </span>
          </div>
        </div>

        {/* Workspace summary */}
        <div className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5 shadow-sm sm:p-6">
          <div className="flex items-center gap-3">
            <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${cardStyles.icon}`}>
              <Activity size={21} />
            </div>

            <div>
              <h2 className="font-bold text-[var(--color-text-primary)]">
                Workspace summary
              </h2>

              <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
                Your current development activity
              </p>
            </div>
          </div>

          <div className="mt-6 divide-y divide-[var(--color-border-subtle)]">
            <div className="flex items-center justify-between gap-4 py-4">
              <div className="flex items-center gap-3">
                <Users
                  size={18}
                  className="text-[var(--color-brand-700)]"
                />
                <span className="text-sm text-[var(--color-text-secondary)]">
                  Teams
                </span>
              </div>

              <span className="font-semibold text-[var(--color-text-primary)]">
                {teams.length}
              </span>
            </div>

            <div className="flex items-center justify-between gap-4 py-4">
              <div className="flex items-center gap-3">
                <FolderKanban
                  size={18}
                  className="text-[var(--color-brand-700)]"
                />
                <span className="text-sm text-[var(--color-text-secondary)]">
                  Projects
                </span>
              </div>

              <span className="font-semibold text-[var(--color-text-primary)]">
                {projects.length}
              </span>
            </div>

            <div className="flex items-center justify-between gap-4 py-4">
              <div className="flex items-center gap-3">
                <Clock3 size={18} className="text-amber-600" />
                <span className="text-sm text-[var(--color-text-secondary)]">
                  Awaiting review
                </span>
              </div>

              <span className="font-semibold text-[var(--color-text-primary)]">
                {openReviews}
              </span>
            </div>

            <div className="flex items-center justify-between gap-4 py-4">
              <div className="flex items-center gap-3">
                <XCircle size={18} className="text-amber-600" />
                <span className="text-sm text-[var(--color-text-secondary)]">
                  Changes requested
                </span>
              </div>

              <span className="font-semibold text-[var(--color-text-primary)]">
                {changesRequested}
              </span>
            </div>
          </div>

          <Link
            to="/teams"
            className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-[var(--color-brand-700)] transition hover:text-[var(--color-brand-900)]"
          >
            Explore your teams
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>

      {/* Recent review activity */}
      <section className="overflow-hidden rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] shadow-sm">
        <div className="flex flex-col justify-between gap-3 border-b border-[var(--color-border-subtle)] px-5 py-4 sm:flex-row sm:items-center sm:px-6">
          <div>
            <h2 className="font-bold text-[var(--color-text-primary)]">
              Recent review activity
            </h2>

            <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
              The latest reviews across your projects
            </p>
          </div>

          <span className="w-fit rounded-lg border border-[var(--color-border-subtle)] px-3 py-1.5 text-xs text-[var(--color-text-secondary)]">
            {recentReviews.length} recent
          </span>
        </div>

        {recentReviews.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-12 text-center">
            <div className={`flex h-12 w-12 items-center justify-center rounded-2xl ${cardStyles.icon}`}>
              <GitPullRequest size={23} />
            </div>

            <p className="mt-4 font-medium text-[var(--color-text-primary)]">
              No review activity yet
            </p>

            <p className="mt-1 max-w-sm text-sm text-[var(--color-text-secondary)]">
              Once your projects have code reviews, their activity will appear here.
            </p>

            <Link
              to="/teams"
              className="mt-4 text-sm font-semibold text-[var(--color-brand-700)] hover:text-[var(--color-brand-900)]"
            >
              Browse your teams
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-[var(--color-border-subtle)]">
            {recentReviews.map((review) => (
              <Link
                key={review._id}
                to={`/reviews/${review._id}`}
                className="flex flex-col gap-3 px-5 py-4 transition hover:bg-[var(--color-brand-50)] sm:flex-row sm:items-center sm:justify-between sm:px-6"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <div className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${cardStyles.icon}`}>
                    <GitPullRequest size={19} />
                  </div>

                  <div className="min-w-0">
                    <h3 className="break-words font-medium text-[var(--color-text-primary)]">
                      {review.title || "Untitled review"}
                    </h3>

                    <p className="mt-1 line-clamp-2 text-sm text-[var(--color-text-secondary)]">
                      {review.description || "No description provided."}
                    </p>

                    <p className="mt-2 text-xs text-[var(--color-text-secondary)]">
                      {formatDate(review.createdAt)}
                    </p>
                  </div>
                </div>

                <span
                  className={`w-fit shrink-0 rounded-full border px-3 py-1 text-xs font-medium ${getStatusStyle(review.status)}`}
                >
                  {review.status || "Open"}
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default Analytics;
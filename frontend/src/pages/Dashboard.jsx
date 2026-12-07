import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
    ArrowRight,
    ArrowUpRight,
    Bell,
    CheckCircle2,
    Clock3,
    GitPullRequest,
    Gauge,
    RefreshCw,
    ShieldAlert,
    Sparkles,
    Users,
} from "lucide-react";
import api from "../services/api";
import { useAuth } from "../hooks/useAuth";

const trend = [72, 74, 73, 77, 80, 79, 83, 86];
const EMPTY_ARRAY = [];
const statusTone = {
    Open: "bg-info-soft text-info",
    "Changes Requested": "bg-warning-soft text-warning",
    Approved: "bg-success-soft text-success",
};
const formatTime = (date) => {
    const value = new Date(date || 0);
    if (Number.isNaN(value.getTime())) return "—";
    const elapsed = Math.max(0, Date.now() - value.getTime());
    if (elapsed < 3600000) return `${Math.max(1, Math.floor(elapsed / 60000))}m ago`;
    if (elapsed < 86400000) return `${Math.floor(elapsed / 3600000)}h ago`;
    return `${Math.floor(elapsed / 86400000)}d ago`;
};

export default function Dashboard() {
    const { token } = useAuth();
    const [snapshot, setSnapshot] = useState(null);
    const [loadState, setLoadState] = useState({ token: null, loading: true, error: "" });
    const currentSnapshot = snapshot?.token === token ? snapshot : null;
    const reviews = currentSnapshot?.reviews || EMPTY_ARRAY;
    const projects = currentSnapshot?.projects || EMPTY_ARRAY;
    const teams = currentSnapshot?.teams || EMPTY_ARRAY;
    const notifications = currentSnapshot?.notifications || EMPTY_ARRAY;
    const loading = Boolean(token) && (loadState.token !== token || loadState.loading);
    const error = loadState.token === token ? loadState.error : "";

    const [reloadVersion, setReloadVersion] = useState(0);
    const fetchSnapshot = useCallback(async (signal) => {
        const requestConfig = signal ? { signal } : undefined;
        const [teamRes, projectRes, notificationRes] = await Promise.all([
            api.get("/teams", requestConfig),
            api.get("/projects", requestConfig),
            api.get("/notifications", requestConfig),
        ]);
        const projectRows = projectRes.data || [];
        const reviewRows = (
            await Promise.all(
                projectRows.map((project) =>
                    api.get(`/reviews/project/${project._id}`, requestConfig)
                )
            )
        ).flatMap((response) => response.data || []);
        return {
            teams: teamRes.data || [],
            projects: projectRows,
            notifications: notificationRes.data.notifications || [],
            reviews: reviewRows,
        };
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        fetchSnapshot(controller.signal)
            .then((result) => {
                if (controller.signal.aborted) return;
                setSnapshot({ token, ...result });
                setLoadState({ token, loading: false, error: "" });
            })
            .catch((err) => {
                if (controller.signal.aborted) return;
                setLoadState({
                    token,
                    loading: false,
                    error: err.response?.data?.message || "Unable to load dashboard data.",
                });
            });
        return () => controller.abort();
    }, [fetchSnapshot, reloadVersion, token]);

    const refresh = () => {
        setLoadState({ token, loading: true, error: "" });
        setReloadVersion((version) => version + 1);
    };

    const recentReviews = useMemo(
        () =>
            [...reviews]
                .sort(
                    (a, b) =>
                        new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt)
                )
                .slice(0, 5),
        [reviews]
    );
    const recentActivity = useMemo(
        () =>
            [...notifications]
                .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
                .slice(0, 6),
        [notifications]
    );
    const criticalCount = reviews.reduce(
        (total, review) =>
            total +
            (review.aiReview?.issues || []).filter(
                (issue) => String(issue.severity).toLowerCase() === "critical"
            ).length,
        0
    );
    const stats = [
        {
            label: "Open reviews",
            value: reviews.filter((review) => review.status === "Open").length,
            delta: "Awaiting review",
            icon: GitPullRequest,
            tone: "text-info",
        },
        {
            label: "Critical findings",
            value: criticalCount,
            delta: "Across your reviews",
            icon: ShieldAlert,
            tone: criticalCount ? "text-danger" : "text-success",
        },
        {
            label: "Avg. time to review",
            value: "—",
            delta: "Not available yet",
            icon: Clock3,
            tone: "text-muted-foreground",
        },
        {
            label: "Quality score",
            value: "—",
            delta: "Not available yet",
            icon: Gauge,
            tone: "text-muted-foreground",
        },
    ];

    if (loading)
        return (
            <div className="flex min-h-64 items-center justify-center gap-2 text-muted-foreground">
                <RefreshCw className="size-4 animate-spin" />
                Loading dashboard…
            </div>
        );
    if (error && !reviews.length && !projects.length)
        return (
            <div className="rounded-md border border-danger/30 bg-danger-soft p-5">
                <p>{error}</p>
                <button
                    onClick={refresh}
                    className="mt-3 rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground"
                >
                    Retry
                </button>
            </div>
        );

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-semibold">Good to have you back.</h1>
                    <p className="mt-1 text-sm text-muted-foreground">Your workspace at a glance</p>
                </div>
                <div className="flex gap-2">
                    <Link
                        to="/analytics"
                        className="inline-flex h-9 items-center rounded-md border border-border bg-card px-3 text-sm font-medium hover:bg-accent"
                    >
                        View analytics
                    </Link>
                    <Link
                        to="/reviews/upload"
                        className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground"
                    >
                        <span>New review</span>
                        <ArrowRight className="size-4" />
                    </Link>
                </div>
            </div>
            {error && (
                <p role="alert" className="text-sm text-warning">
                    Some dashboard data may be out of date: {error}
                </p>
            )}
            <section
                aria-label="Workspace statistics"
                className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-4"
            >
                {stats.map(({ label, value, delta, icon: Icon, tone }) => (
                    <article key={label} className="card-surface p-4">
                        <div className="flex items-center justify-between text-sm text-muted-foreground">
                            <span>{label}</span>
                            <Icon className="size-4" />
                        </div>
                        <p className="mt-3 text-3xl font-semibold tabular-nums">{value}</p>
                        <p className={`mt-1 text-xs ${tone}`}>{delta}</p>
                    </article>
                ))}
            </section>
            <section className="grid gap-6 xl:grid-cols-3">
                <div className="card-surface overflow-hidden xl:col-span-2">
                    <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
                        <div>
                            <h2 className="text-sm font-semibold">Recent reviews</h2>
                            <p className="text-xs text-muted-foreground">Across your projects</p>
                        </div>
                        <Link to="/reviews" className="text-xs font-medium text-primary">
                            All reviews <ArrowUpRight className="inline size-3" />
                        </Link>
                    </header>
                    {recentReviews.length ? (
                        <ul className="divide-y divide-border">
                            {recentReviews.map((review) => {
                                const project = projects.find(
                                    (item) =>
                                        item._id === review.project ||
                                        item._id === review.project?._id
                                );
                                return (
                                    <li key={review._id}>
                                        <Link
                                            to={`/reviews/${review._id}`}
                                            className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-surface"
                                        >
                                            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-secondary text-[10px] font-semibold">
                                                {(review.createdBy?.name || "DC")
                                                    .split(" ")
                                                    .map((word) => word[0])
                                                    .join("")
                                                    .slice(0, 2)}
                                            </span>
                                            <div className="min-w-0 flex-1">
                                                <p className="truncate text-sm font-medium">
                                                    {review.title}
                                                </p>
                                                <p className="truncate font-mono text-xs text-muted-foreground">
                                                    {project?.name || "Project"} ·{" "}
                                                    {review.createdBy?.name || "Team review"}
                                                </p>
                                            </div>
                                            <span className="text-xs text-muted-foreground">
                                                {review.aiReview?.issues?.length || 0} findings
                                            </span>
                                            <span
                                                className={`rounded-full px-2 py-0.5 text-xs ${statusTone[review.status] || "bg-muted text-muted-foreground"}`}
                                            >
                                                {review.status || "Open"}
                                            </span>
                                            <span className="text-xs text-muted-foreground">
                                                {formatTime(review.updatedAt || review.createdAt)}
                                            </span>
                                        </Link>
                                    </li>
                                );
                            })}
                        </ul>
                    ) : (
                        <div className="p-10 text-center">
                            <GitPullRequest className="mx-auto size-6 text-muted-foreground" />
                            <p className="mt-2 text-sm font-medium">No reviews yet</p>
                            <Link
                                to="/reviews/upload"
                                className="mt-2 inline-block text-sm text-primary"
                            >
                                Upload files for review
                            </Link>
                        </div>
                    )}
                </div>
                <div className="card-surface">
                    <header className="flex items-center justify-between border-b border-border px-4 py-3">
                        <h2 className="text-sm font-semibold">Activity</h2>
                        <span className="text-xs text-success">● Live</span>
                    </header>
                    {recentActivity.length ? (
                        <ul className="divide-y divide-border">
                            {recentActivity.map((item) => (
                                <li key={item._id} className="flex gap-3 px-4 py-3">
                                    <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                                        <Bell className="size-3" />
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        <p className="text-sm leading-snug">{item.message}</p>
                                        <p className="mt-1 text-xs text-muted-foreground">
                                            {formatTime(item.createdAt)}
                                        </p>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <div className="p-8 text-center text-sm text-muted-foreground">
                            No recent activity
                        </div>
                    )}
                </div>
            </section>
            <section className="grid gap-6 lg:grid-cols-3">
                <div className="card-surface lg:col-span-2">
                    <header className="flex items-center justify-between border-b border-border px-4 py-3">
                        <div>
                            <h2 className="text-sm font-semibold">Code quality</h2>
                            <p className="text-xs text-muted-foreground">
                                Sample trend until analytics is connected
                            </p>
                        </div>
                        <Link to="/analytics" className="text-xs text-primary">
                            Details <ArrowUpRight className="inline size-3" />
                        </Link>
                    </header>
                    <div className="h-48 p-4">
                        <svg
                            viewBox="0 0 640 150"
                            role="img"
                            aria-label="Sample code quality trend"
                            className="h-full w-full"
                        >
                            <polyline
                                points={trend
                                    .map(
                                        (value, index) => `${index * 90},${140 - (value - 65) * 5}`
                                    )
                                    .join(" ")}
                                fill="none"
                                stroke="var(--primary)"
                                strokeWidth="3"
                            />
                            <path
                                d={`M0 150 ${trend.map((value, index) => `L${index * 90} ${140 - (value - 65) * 5}`).join(" ")} L630 150 Z`}
                                fill="var(--primary-soft)"
                                opacity=".7"
                            />
                        </svg>
                    </div>
                </div>
                <div className="card-surface">
                    <header className="border-b border-border px-4 py-3">
                        <h2 className="text-sm font-semibold">Quick actions</h2>
                    </header>
                    <div className="grid grid-cols-2 gap-2 p-3">
                        {[
                            { to: "/reviews/upload", label: "Start review", icon: GitPullRequest },
                            { to: "/teams", label: "Invite teammate", icon: Users },
                            { to: "/teams", label: "Add project", icon: CheckCircle2 },
                            { to: "/analytics", label: "AI summary", icon: Sparkles },
                        ].map(({ to, label, icon: Icon }) => (
                            <Link
                                key={label}
                                to={to}
                                className="card-surface p-3 text-sm font-medium hover:bg-surface"
                            >
                                <Icon className="mb-2 size-4 text-primary" />
                                {label}
                            </Link>
                        ))}
                    </div>
                    <div className="px-4 pb-3 text-xs text-muted-foreground">
                        {projects.length} projects · {teams.length} teams
                    </div>
                </div>
            </section>
        </div>
    );
}

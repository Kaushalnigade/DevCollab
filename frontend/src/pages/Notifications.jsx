import { useCallback, useEffect, useState } from "react";
import {
    Bell,
    CheckCheck,
    Trash2,
    Sparkles,
    MessageSquare,
    GitPullRequest,
    Mail,
    RefreshCw,
    ArrowUpRight,
    ChevronLeft,
    ChevronRight,
} from "lucide-react";
import { Link } from "react-router-dom";
import api from "../services/api";
import { connectAuthenticatedSocket } from "../services/authSocket";
import { useAuth } from "../hooks/useAuth";

const RECENT_SIZE = 10;
const HISTORY_SIZE = 25;
const DEFAULT_META = { page: 1, pages: 1, total: 0, unreadCount: 0 };
const iconFor = (type) =>
    ({
        comment: MessageSquare,
        review: GitPullRequest,
        review_status: CheckCheck,
        invitation: Mail,
        ai_review: Sparkles,
    })[type] || Bell;
const relativeTime = (value) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const mins = Math.floor((Date.now() - date.getTime()) / 60000);
    if (mins < 60) return `${Math.max(mins, 1)}m ago`;
    if (mins < 1440) return `${Math.floor(mins / 60)}h ago`;
    return `${Math.floor(mins / 1440)}d ago`;
};
const syncBadge = () => window.dispatchEvent(new Event("devcollab:notifications-changed"));
const internalPath = (value) =>
    typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? value : "";
const targetFor = (item) =>
    internalPath(item.link) || (item.type === "invitation" ? "/invitations" : "/reviews");

export default function Notifications({ mode = "recent" }) {
    const isHistory = mode === "history";
    const pageSize = isHistory ? HISTORY_SIZE : RECENT_SIZE;
    const { token } = useAuth();
    const [result, setResult] = useState(null);
    const [page, setPage] = useState(1);
    const [filter, setFilter] = useState("all");
    const queryKey = `${token || ""}:${page}:${pageSize}:${filter}`;
    const currentResult = result?.key === queryKey ? result : null;
    const notifications = currentResult?.notifications || [];
    const meta = currentResult?.meta || DEFAULT_META;
    const loading = !currentResult;
    const [actionErrorState, setActionErrorState] = useState({ key: "", message: "" });
    const actionError = actionErrorState.key === queryKey ? actionErrorState.message : "";
    const error = currentResult?.error || actionError;
    const setActionError = (message) => setActionErrorState({ key: queryKey, message });

    const load = useCallback(
        async (signal) => {
            const { data } = await api.get("/notifications", {
                params: { page, limit: pageSize, filter },
                ...(signal ? { signal } : {}),
            });
            return data;
        },
        [page, pageSize, filter]
    );

    const applyResult = useCallback(
        (data) => {
            const pages = data.pages || 1;
            if (page > pages) {
                setPage(pages);
                return;
            }
            setResult({
                key: queryKey,
                notifications: data.notifications || [],
                meta: {
                    page: data.page || page,
                    pages,
                    total: data.total || 0,
                    unreadCount: data.unreadCount || 0,
                },
                error: "",
            });
        },
        [page, queryKey]
    );

    const refresh = useCallback(
        (signal) => {
            return load(signal)
                .then((data) => {
                    if (!signal?.aborted) applyResult(data);
                })
                .catch((err) => {
                    if (!signal?.aborted)
                        setResult({
                            key: queryKey,
                            notifications: [],
                            meta: DEFAULT_META,
                            error: err.response?.data?.message || "Failed to fetch notifications",
                        });
                });
        },
        [applyResult, load, queryKey]
    );

    useEffect(() => {
        const controller = new AbortController();
        refresh(controller.signal);
        return () => controller.abort();
    }, [refresh]);

    useEffect(() => {
        if (!token) return undefined;
        const { socket, close } = connectAuthenticatedSocket(token);
        const onNotification = (item) => {
            setResult((current) => {
                const currentMeta = current?.key === queryKey ? current.meta : DEFAULT_META;
                const currentItems = current?.key === queryKey ? current.notifications : [];
                const total = currentMeta.total + (filter === "all" || filter === "unread" ? 1 : 0);
                return {
                    key: queryKey,
                    notifications:
                        page === 1 && (filter === "all" || filter === "unread")
                            ? currentItems.some((row) => row._id === item._id)
                                ? currentItems
                                : [item, ...currentItems].slice(0, pageSize)
                            : currentItems,
                    meta: {
                        ...currentMeta,
                        total,
                        pages: Math.max(1, Math.ceil(total / pageSize)),
                        unreadCount: currentMeta.unreadCount + 1,
                    },
                    error: "",
                };
            });
        };
        const onNotificationStateChanged = () => refresh();
        socket.on("newNotification", onNotification);
        socket.on("notificationStateChanged", onNotificationStateChanged);
        return () => {
            socket.off("newNotification", onNotification);
            socket.off("notificationStateChanged", onNotificationStateChanged);
            close();
        };
    }, [token, page, filter, pageSize, queryKey, refresh]);

    const markRead = async (id) => {
        try {
            await api.patch(`/notifications/${id}/read`);
            syncBadge();
            await refresh();
        } catch (err) {
            setActionError(err.response?.data?.message || "Failed to mark notification as read");
        }
    };
    const markAll = async () => {
        try {
            await api.patch("/notifications/read-all");
            syncBadge();
            await refresh();
        } catch (err) {
            setActionError(
                err.response?.data?.message || "Failed to mark all notifications as read"
            );
        }
    };
    const remove = async (id) => {
        try {
            await api.delete(`/notifications/${id}`);
            syncBadge();
            await refresh();
        } catch (err) {
            setActionError(err.response?.data?.message || "Failed to delete notification");
        }
    };
    const openNotification = (item) => {
        if (!item.isRead) void markRead(item._id);
    };
    const changeFilter = (next) => {
        setActionError("");
        setFilter(next);
        setPage(1);
    };

    return (
        <div className="space-y-6">
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-semibold">
                        {isHistory ? "Notification history" : "Recent notifications"}
                    </h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                        {isHistory
                            ? "Your complete notification history."
                            : "The latest updates from your teams and active reviews."}
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    {isHistory ? (
                        <Link
                            to="/notifications"
                            className="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-card px-3 text-sm font-medium hover:bg-accent"
                        >
                            Recent notifications
                        </Link>
                    ) : (
                        <Link
                            to="/notifications/history"
                            className="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-card px-3 text-sm font-medium hover:bg-accent"
                        >
                            View notification history <ArrowUpRight className="size-4" />
                        </Link>
                    )}
                    <button
                        onClick={markAll}
                        disabled={!meta.unreadCount}
                        className="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-card px-3 text-sm font-medium hover:bg-accent disabled:opacity-50"
                    >
                        <CheckCheck className="size-4" />
                        Mark all as read
                    </button>
                </div>
            </header>
            <section className="card-surface overflow-hidden">
                <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
                    <div className="flex gap-1">
                        {["all", "unread", "read"].map((item) => (
                            <button
                                key={item}
                                onClick={() => changeFilter(item)}
                                className={`rounded-md px-3 py-1.5 text-sm capitalize ${filter === item ? "bg-secondary font-medium text-secondary-foreground" : "text-muted-foreground hover:bg-accent"}`}
                            >
                                {item}
                                {item === "unread" ? ` (${meta.unreadCount})` : ""}
                            </button>
                        ))}
                    </div>
                    <span className="ml-auto text-xs text-muted-foreground">
                        {isHistory
                            ? `${meta.total} notifications`
                            : `Showing ${notifications.length} of ${meta.total}`}
                    </span>
                </div>
                {loading ? (
                    <div className="flex items-center justify-center gap-2 p-12 text-sm text-muted-foreground">
                        <RefreshCw className="size-4 animate-spin" />
                        Loading notifications…
                    </div>
                ) : error ? (
                    <div role="alert" className="p-6 text-sm text-danger">
                        {error}
                        <button onClick={load} className="ml-3 underline">
                            Retry
                        </button>
                    </div>
                ) : notifications.length === 0 ? (
                    <div className="flex flex-col items-center p-12 text-center">
                        <span className="rounded-full bg-muted p-3 text-muted-foreground">
                            <Bell className="size-5" />
                        </span>
                        <p className="mt-3 text-sm font-medium">
                            {filter === "unread" ? "You’re all caught up" : "No notifications yet"}
                        </p>
                        <p className="mt-1 text-sm text-muted-foreground">
                            New activity will appear here.
                        </p>
                    </div>
                ) : (
                    <ul className="divide-y divide-border">
                        {notifications.map((item) => {
                            const Icon = iconFor(item.type);
                            return (
                                <li
                                    key={item._id}
                                    className={`flex items-start gap-3 px-4 py-4 ${item.isRead ? "" : "bg-primary-soft/40"}`}
                                >
                                    <Link
                                        to={targetFor(item)}
                                        onClick={() => openNotification(item)}
                                        aria-label={`Open notification: ${item.message}`}
                                        className="flex min-w-0 flex-1 items-start gap-3 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    >
                                        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-card text-primary ring-1 ring-border">
                                            <Icon className="size-4" />
                                        </span>
                                        <span className="min-w-0 flex-1">
                                            <span className="block text-sm leading-6 hover:text-primary">
                                                {item.message}
                                                <ArrowUpRight className="ml-1 inline size-3.5" />
                                            </span>
                                            <span className="mt-1 block text-xs text-muted-foreground">
                                                {relativeTime(item.createdAt)}
                                            </span>
                                        </span>
                                    </Link>
                                    <div className="flex shrink-0 items-center gap-1">
                                        {!item.isRead && (
                                            <button
                                                onClick={() => markRead(item._id)}
                                                aria-label="Mark as read"
                                                title="Mark as read"
                                                className="rounded-md p-2 text-muted-foreground hover:bg-card hover:text-primary"
                                            >
                                                <CheckCheck className="size-4" />
                                            </button>
                                        )}
                                        <button
                                            onClick={() => remove(item._id)}
                                            aria-label="Delete notification"
                                            title="Delete"
                                            className="rounded-md p-2 text-muted-foreground hover:bg-danger-soft hover:text-danger"
                                        >
                                            <Trash2 className="size-4" />
                                        </button>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                )}
                {isHistory && !loading && meta.pages > 1 && (
                    <footer className="flex items-center justify-between border-t border-border px-4 py-3">
                        <span className="text-xs text-muted-foreground">
                            Page {page} of {meta.pages}
                        </span>
                        <div className="flex gap-2">
                            <button
                                type="button"
                                disabled={page <= 1}
                                onClick={() => setPage((value) => Math.max(1, value - 1))}
                                className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-2.5 text-xs disabled:opacity-40"
                            >
                                <ChevronLeft className="size-4" />
                                Previous
                            </button>
                            <button
                                type="button"
                                disabled={page >= meta.pages}
                                onClick={() => setPage((value) => Math.min(meta.pages, value + 1))}
                                className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-2.5 text-xs disabled:opacity-40"
                            >
                                Next
                                <ChevronRight className="size-4" />
                            </button>
                        </div>
                    </footer>
                )}
            </section>
        </div>
    );
}

export function NotificationHistory() {
    return <Notifications mode="history" />;
}

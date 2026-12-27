import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Link, useParams } from "react-router-dom";
import {
    ArrowLeft,
    CheckCircle2,
    Clock3,
    LoaderCircle,
    MessageSquare,
    RefreshCw,
    Send,
    Sparkles,
    Trash2,
} from "lucide-react";
import api from "../services/api";
import ConfirmationDialog from "../components/ConfirmationDialog";
import { useConfirmation } from "../hooks/useConfirmation";
import { connectAuthenticatedSocket } from "../services/authSocket";
import { useAuth } from "../hooks/useAuth";

const severityTone = {
    Critical: "bg-danger-soft text-danger",
    High: "bg-warning-soft text-warning",
    Medium: "bg-info-soft text-info",
    Low: "bg-muted text-muted-foreground",
    Info: "bg-muted text-muted-foreground",
};
const dateLabel = (value) => (value ? new Date(value).toLocaleString() : "");

export default function ReviewDetails() {
    const { confirmation, confirm, resolveConfirmation } = useConfirmation();
    const { reviewId } = useParams();
    const { token } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const reviewKey = `${token || ""}:${reviewId}`;
    const [reviewState, setReviewState] = useState(null);
    const currentReviewState = reviewState?.key === reviewKey ? reviewState : null;
    const data = currentReviewState?.data || null;
    const loading = !currentReviewState || currentReviewState.loading;
    const error = currentReviewState?.error || "";
    const currentUserId = currentReviewState?.userId || "";
    const [comment, setComment] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [commentError, setCommentError] = useState("");
    const [statusUpdating, setStatusUpdating] = useState(false);
    const [deletingReview, setDeletingReview] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [editedContent, setEditedContent] = useState("");
    const [actionError, setActionError] = useState("");

    const fetchReview = useCallback(
        async (signal) => {
            const requestConfig = signal ? { signal } : undefined;
            const [response, userResponse] = await Promise.all([
                api.get(`/reviews/${reviewId}`, requestConfig),
                api.get("/auth/me", requestConfig),
            ]);
            return {
                data: response.data,
                userId: String(userResponse.data?._id || ""),
            };
        },
        [reviewId]
    );

    const reloadReview = useCallback(async () => {
        try {
            const result = await fetchReview();
            setReviewState({ key: reviewKey, ...result, loading: false, error: "" });
        } catch (err) {
            setReviewState({
                key: reviewKey,
                data: null,
                userId: "",
                loading: false,
                error: err.response?.data?.message || "Could not load this review.",
            });
        }
    }, [fetchReview, reviewKey]);

    useEffect(() => {
        const controller = new AbortController();
        fetchReview(controller.signal)
            .then((result) => {
                if (!controller.signal.aborted)
                    setReviewState({ key: reviewKey, ...result, loading: false, error: "" });
            })
            .catch((err) => {
                if (!controller.signal.aborted)
                    setReviewState({
                        key: reviewKey,
                        data: null,
                        userId: "",
                        loading: false,
                        error: err.response?.data?.message || "Could not load this review.",
                    });
            });
        return () => controller.abort();
    }, [fetchReview, reviewKey]);
    useEffect(() => {
        if (!data || !location.hash) return undefined;
        const targetId = decodeURIComponent(location.hash.slice(1));
        const frame = window.requestAnimationFrame(() => {
            const target = document.getElementById(targetId);
            if (!target) return;
            target.scrollIntoView({ behavior: "smooth", block: "center" });
            target.focus({ preventScroll: true });
        });
        return () => window.cancelAnimationFrame(frame);
    }, [data, location.hash]);
    useEffect(() => {
        if (!token) return undefined;
        const { socket, close } = connectAuthenticatedSocket(token);
        socket.emit("joinReview", reviewId);
        const onCompleted = (payload) => {
            if (String(payload.reviewId) === String(reviewId)) void reloadReview();
        };
        const onNewComment = (newComment) => {
            const commentReviewId = newComment.review?._id || newComment.review;
            if (String(commentReviewId) !== String(reviewId)) return;
            setReviewState((current) => {
                if (current?.key !== reviewKey || !current.data) return current;
                const existingComments = current.data.comments || [];
                if (existingComments.some((item) => String(item._id) === String(newComment._id)))
                    return current;
                return {
                    ...current,
                    data: {
                        ...current.data,
                        comments: [...existingComments, newComment],
                    },
                };
            });
        };
        socket.on("aiReviewCompleted", onCompleted);
        socket.on("newComment", onNewComment);
        return () => {
            socket.off("aiReviewCompleted", onCompleted);
            socket.off("newComment", onNewComment);
            socket.emit("leaveReview", reviewId);
            close();
        };
    }, [reviewId, reloadReview, reviewKey, token]);

    const review = data?.review;
    const comments = data?.comments || [];
    const history = data?.history || [];
    const activities = data?.activities || [];
    const canDeleteReview =
        String(review?.project?.createdBy?._id || review?.project?.createdBy || "") ===
        currentUserId;

    const addComment = async (event) => {
        event.preventDefault();
        const content = comment.trim();
        if (!content) return;
        setSubmitting(true);
        setCommentError("");
        try {
            await api.post("/comments", { content, reviewId });
            setComment("");
            await reloadReview();
        } catch (err) {
            setCommentError(err.response?.data?.message || "Could not add your comment.");
        } finally {
            setSubmitting(false);
        }
    };
    const changeStatus = async (event) => {
        const status = event.target.value;
        setStatusUpdating(true);
        setActionError("");
        try {
            await api.patch(`/reviews/${reviewId}/status`, { status });
            await reloadReview();
        } catch (err) {
            setActionError(err.response?.data?.message || "Could not update the review status.");
        } finally {
            setStatusUpdating(false);
        }
    };
    const saveComment = async (id) => {
        const content = editedContent.trim();
        if (!content) return;
        setActionError("");
        try {
            await api.patch(`/comments/${id}`, { content });
            setEditingId(null);
            setEditedContent("");
            await reloadReview();
        } catch (err) {
            setActionError(err.response?.data?.message || "Could not update the comment.");
        }
    };
    const deleteComment = async (id) => {
        if (!(await confirm("Delete this comment?", "Delete comment"))) return;
        setActionError("");
        try {
            await api.delete(`/comments/${id}`);
            await reloadReview();
        } catch (err) {
            setActionError(err.response?.data?.message || "Could not delete the comment.");
        }
    };
    const deleteReview = async () => {
        if (
            !canDeleteReview ||
            !(await confirm(
                "Delete this review? Its comments and AI review history will also be removed. Uploaded project files will remain.",
                "Delete review"
            ))
        )
            return;
        setDeletingReview(true);
        setActionError("");
        try {
            await api.delete(`/reviews/${reviewId}`);
            navigate("/reviews", { replace: true });
        } catch (err) {
            setActionError(err.response?.data?.message || "Could not delete this review.");
        } finally {
            setDeletingReview(false);
        }
    };

    if (loading)
        return (
            <div className="flex min-h-64 items-center justify-center gap-2 text-sm text-muted-foreground">
                <LoaderCircle className="size-4 animate-spin" />
                Loading review…
            </div>
        );
    if (error || !review)
        return (
            <section className="card-surface p-6">
                <h1 className="text-lg font-semibold">Review unavailable</h1>
                <p role="alert" className="mt-2 text-sm text-danger">
                    {error || "Review not found."}
                </p>
                <div className="mt-4 flex gap-3">
                    <button
                        onClick={() => void reloadReview()}
                        className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm"
                    >
                        <RefreshCw className="size-4" />
                        Retry
                    </button>
                    <Link
                        to="/reviews"
                        className="inline-flex items-center gap-2 rounded-md action-primary px-3 py-2 text-sm"
                    >
                        <ArrowLeft className="size-4" />
                        All reviews
                    </Link>
                </div>
            </section>
        );

    return (
        <div className="mx-auto max-w-6xl space-y-6">
            <ConfirmationDialog request={confirmation} onResolve={resolveConfirmation} />
            <Link
                to="/reviews"
                className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
            >
                <ArrowLeft className="size-4" />
                Code reviews
            </Link>
            <header className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                    <p className="text-xs font-medium uppercase tracking-wider text-primary">
                        Review details
                    </p>
                    <h1 className="mt-1 break-words text-2xl font-semibold">{review.title}</h1>
                    <p className="mt-2 text-sm text-muted-foreground">
                        {review.description || "No description provided."}
                    </p>
                    <p className="mt-2 text-xs text-muted-foreground">
                        {review.project?.name || "Project"} · Created by{" "}
                        {review.createdBy?.name || "Unknown"} · {dateLabel(review.createdAt)}
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-2 text-sm">
                        <span className="text-muted-foreground">Status</span>
                        <select
                            value={review.status || "Open"}
                            onChange={changeStatus}
                            disabled={statusUpdating}
                            className="h-10 rounded-md border border-input bg-card px-3"
                        >
                            <option>Open</option>
                            <option>Approved</option>
                            <option>Changes Requested</option>
                        </select>
                    </label>
                    {canDeleteReview && (
                        <button
                            type="button"
                            onClick={deleteReview}
                            disabled={deletingReview}
                            className="inline-flex h-10 items-center gap-2 rounded-md border border-danger/30 px-3 text-sm font-medium text-danger hover:bg-danger-soft disabled:opacity-50"
                        >
                            <Trash2 className="size-4" />
                            {deletingReview ? "Deleting…" : "Delete review"}
                        </button>
                    )}
                </div>
            </header>
            {actionError && (
                <p
                    role="alert"
                    className="rounded-md border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger"
                >
                    {actionError}
                </p>
            )}
            <section className="card-surface overflow-hidden">
                <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                    <div>
                        <h2 className="flex items-center gap-2 text-sm font-semibold">
                            <Sparkles className="size-4 text-primary" />
                            AI review results
                        </h2>
                        <p className="text-xs text-muted-foreground">
                            Findings from every file reviewed
                        </p>
                    </div>
                    <span className="text-xs text-muted-foreground">
                        {history.length} file {history.length === 1 ? "run" : "runs"}
                    </span>
                </header>
                {history.length === 0 ? (
                    <div className="p-8 text-center">
                        <Sparkles className="mx-auto size-6 text-muted-foreground" />
                        <p className="mt-2 text-sm font-medium">No AI results yet</p>
                        <p className="mt-1 text-sm text-muted-foreground">
                            Upload a source file and start an AI review to see its summary and
                            findings here.
                        </p>
                        <Link
                            to="/reviews/upload"
                            className="mt-3 inline-flex rounded-md action-primary px-3 py-2 text-sm"
                        >
                            Upload a file
                        </Link>
                    </div>
                ) : (
                    <div className="divide-y divide-border">
                        {history.map((run) => (
                            <article
                                key={run._id}
                                id={run.file?._id ? `file-${run.file._id}` : undefined}
                                tabIndex={-1}
                                className="scroll-mt-24 p-4 outline-none focus-visible:ring-2 focus-visible:ring-primary sm:p-5"
                            >
                                <header className="flex flex-wrap items-start justify-between gap-2">
                                    <div>
                                        <h3 className="text-base font-semibold">
                                            {run.file?.originalName || "Uploaded source file"}
                                        </h3>
                                        <p className="mt-1 text-xs text-muted-foreground">
                                            Reviewed by {run.reviewedBy?.name || "team member"} ·{" "}
                                            {dateLabel(run.createdAt)}
                                        </p>
                                    </div>
                                    <span className="rounded-full bg-secondary px-2.5 py-1 text-xs">
                                        {run.aiReview?.issues?.length || 0} findings
                                    </span>
                                </header>
                                {run.aiReview?.summary && (
                                    <div className="mt-4 rounded-md bg-surface p-4">
                                        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                            Summary
                                        </p>
                                        <p className="whitespace-pre-wrap text-sm leading-6">
                                            {run.aiReview.summary}
                                        </p>
                                    </div>
                                )}
                                {run.aiReview?.issues?.length ? (
                                    <div className="mt-4 space-y-3">
                                        {run.aiReview.issues.map((issue, index) => (
                                            <div
                                                key={`${run._id}-${index}`}
                                                className="rounded-md border border-border p-4"
                                            >
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span
                                                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${severityTone[issue.severity] || "bg-muted text-muted-foreground"}`}
                                                    >
                                                        {issue.severity}
                                                    </span>
                                                    <span className="rounded-full bg-secondary px-2 py-0.5 text-xs">
                                                        {issue.category}
                                                    </span>
                                                    {issue.lineNumber && (
                                                        <span className="font-mono text-xs text-muted-foreground">
                                                            Line {issue.lineNumber}
                                                        </span>
                                                    )}
                                                </div>
                                                <h4 className="mt-2 text-sm font-semibold">
                                                    {issue.issue}
                                                </h4>
                                                {issue.explanation && (
                                                    <p className="mt-1 text-sm leading-6 text-muted-foreground">
                                                        {issue.explanation}
                                                    </p>
                                                )}
                                                {issue.suggestedFix && (
                                                    <pre className="mt-3 overflow-x-auto rounded-md bg-surface p-3 text-xs leading-5">
                                                        {issue.suggestedFix}
                                                    </pre>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="mt-4 rounded-md bg-success-soft p-3 text-sm text-success">
                                        <CheckCircle2 className="mr-2 inline size-4" />
                                        No issues were found in this file.
                                    </p>
                                )}
                            </article>
                        ))}
                    </div>
                )}
            </section>
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
                <section className="card-surface overflow-hidden">
                    <header className="border-b border-border px-4 py-3">
                        <h2 className="flex items-center gap-2 text-sm font-semibold">
                            <MessageSquare className="size-4" />
                            Discussion
                        </h2>
                    </header>
                    <form onSubmit={addComment} className="space-y-3 border-b border-border p-4">
                        <label htmlFor="review-comment" className="text-sm font-medium">
                            Add a comment
                        </label>
                        <textarea
                            id="review-comment"
                            value={comment}
                            onChange={(e) => setComment(e.target.value)}
                            rows={3}
                            maxLength={5000}
                            placeholder="Share feedback about this review…"
                            className="w-full rounded-md border border-input bg-card p-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                        />
                        {commentError && (
                            <p role="alert" className="text-sm text-danger">
                                {commentError}
                            </p>
                        )}
                        <div className="flex justify-end">
                            <button
                                disabled={submitting || !comment.trim()}
                                className="inline-flex items-center gap-2 rounded-md action-primary px-3 py-2 text-sm font-medium"
                            >
                                {submitting ? (
                                    <LoaderCircle className="size-4 animate-spin" />
                                ) : (
                                    <Send className="size-4" />
                                )}
                                Add comment
                            </button>
                        </div>
                    </form>
                    <ul className="divide-y divide-border">
                        {comments.length ? (
                            comments.map((item) => (
                                <li
                                    key={item._id}
                                    id={`comment-${item._id}`}
                                    tabIndex={-1}
                                    className="scroll-mt-24 p-4 outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                >
                                    <div className="flex justify-between gap-3">
                                        <span className="text-sm font-medium">
                                            {item.createdBy?.name || "Team member"}
                                        </span>
                                        <time className="text-xs text-muted-foreground">
                                            {dateLabel(item.createdAt)}
                                        </time>
                                    </div>
                                    {editingId === item._id ? (
                                        <div className="mt-3 space-y-2">
                                            <textarea
                                                value={editedContent}
                                                onChange={(e) => setEditedContent(e.target.value)}
                                                rows={3}
                                                className="w-full rounded-md border border-input bg-card p-3 text-sm"
                                            />
                                            <div className="flex gap-2">
                                                <button
                                                    onClick={() => saveComment(item._id)}
                                                    className="rounded-md action-primary px-3 py-1.5 text-xs"
                                                >
                                                    Save
                                                </button>
                                                <button
                                                    onClick={() => setEditingId(null)}
                                                    className="rounded-md border border-border px-3 py-1.5 text-xs"
                                                >
                                                    Cancel
                                                </button>
                                            </div>
                                        </div>
                                    ) : (
                                        <>
                                            <p className="mt-2 whitespace-pre-wrap text-sm leading-6">
                                                {item.content}
                                            </p>
                                            {String(item.createdBy?._id || item.createdBy || "") ===
                                                currentUserId && (
                                                <div className="mt-2 flex gap-3 text-xs">
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setEditingId(item._id);
                                                            setEditedContent(item.content);
                                                        }}
                                                        className="text-primary hover:underline"
                                                    >
                                                        Edit
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => deleteComment(item._id)}
                                                        className="text-danger hover:underline"
                                                    >
                                                        Delete
                                                    </button>
                                                </div>
                                            )}
                                        </>
                                    )}
                                </li>
                            ))
                        ) : (
                            <li className="p-8 text-center text-sm text-muted-foreground">
                                No comments yet.
                            </li>
                        )}
                    </ul>
                </section>
                <aside className="card-surface overflow-hidden">
                    <header className="border-b border-border px-4 py-3">
                        <h2 className="text-sm font-semibold">Review activity</h2>
                    </header>
                    {activities.length ? (
                        <ul className="divide-y divide-border">
                            {activities.map((item) => (
                                <li key={item._id} className="flex gap-3 p-4">
                                    <Clock3 className="mt-0.5 size-4 shrink-0 text-primary" />
                                    <div>
                                        <p className="text-sm">{item.action}</p>
                                        <p className="mt-1 text-xs text-muted-foreground">
                                            {item.performedBy?.name || "Team member"} ·{" "}
                                            {dateLabel(item.createdAt)}
                                        </p>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p className="p-6 text-sm text-muted-foreground">
                            No activity recorded yet.
                        </p>
                    )}
                </aside>
            </div>
        </div>
    );
}

import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, RefreshCw, Trash2 } from "lucide-react";
import api from "../services/api";
import ConfirmationDialog from "../components/ConfirmationDialog";
import { useConfirmation } from "../hooks/useConfirmation";
import ReviewsNav from "../components/ReviewsNav";
import { useAuth } from "../hooks/useAuth";

const tabs = ["all", "Open", "Changes Requested", "Approved"];
const EMPTY_ARRAY = [];

export default function Reviews() {
    const { confirmation, confirm, resolveConfirmation } = useConfirmation();
    const { token } = useAuth();
    const [snapshot, setSnapshot] = useState(null);
    const activeSnapshot = snapshot?.token === token ? snapshot : null;
    const reviews = activeSnapshot?.reviews || EMPTY_ARRAY;
    const projects = activeSnapshot?.projects || EMPTY_ARRAY;
    const userId = activeSnapshot?.userId || "";
    const [loadState, setLoadState] = useState({ token: null, loading: true, error: "" });
    const loading = loadState.token !== token || loadState.loading;
    const [actionError, setActionError] = useState("");
    const error = (loadState.token === token ? loadState.error : "") || actionError;
    const [tab, setTab] = useState("all");
    const [deletingId, setDeletingId] = useState("");
    const [notice, setNotice] = useState("");

    useEffect(() => {
        const controller = new AbortController();
        const requestConfig = { signal: controller.signal };
        Promise.all([api.get("/auth/me", requestConfig), api.get("/projects", requestConfig)])
            .then(async ([userResponse, projectResponse]) => {
                const projectRows = projectResponse.data || [];
                const reviewResponses = await Promise.all(
                    projectRows.map((project) =>
                        api.get(`/reviews/project/${project._id}`, requestConfig)
                    )
                );
                if (controller.signal.aborted) return;
                setSnapshot({
                    token,
                    userId: String(userResponse.data?._id || ""),
                    projects: projectRows,
                    reviews: reviewResponses.flatMap((response) => response.data || []),
                });
                setLoadState({ token, loading: false, error: "" });
            })
            .catch((err) => {
                if (!controller.signal.aborted)
                    setLoadState({
                        token,
                        loading: false,
                        error: err.response?.data?.message || "Could not load code reviews.",
                    });
            });
        return () => controller.abort();
    }, [token]);

    const rows = useMemo(
        () =>
            reviews
                .filter((review) => tab === "all" || review.status === tab)
                .sort(
                    (a, b) =>
                        new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt)
                ),
        [reviews, tab]
    );

    const deleteReview = async (review, project) => {
        if (String(project?.createdBy?._id || project?.createdBy) !== userId) return;
        const confirmed = await confirm(
            `Delete “${review.title}”? Its comments and AI review history will also be removed. Uploaded project files will remain.`,
            "Delete review"
        );
        if (!confirmed) return;
        setDeletingId(review._id);
        setActionError("");
        setNotice("");
        try {
            await api.delete(`/reviews/${review._id}`);
            setSnapshot((current) =>
                current?.token === token
                    ? {
                          ...current,
                          reviews: current.reviews.filter((item) => item._id !== review._id),
                      }
                    : current
            );
            setNotice("Review deleted.");
        } catch (err) {
            setActionError(err.response?.data?.message || "Could not delete this review.");
        } finally {
            setDeletingId("");
        }
    };

    return (
        <div>
            <ConfirmationDialog request={confirmation} onResolve={resolveConfirmation} />
            <header className="mb-5 flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-semibold">Code reviews</h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Every review across your teams
                    </p>
                </div>
                <Link
                    to="/reviews/upload"
                    className="inline-flex h-9 items-center gap-2 rounded-md action-primary px-3 text-sm font-medium"
                >
                    <Plus className="size-4" />
                    New review
                </Link>
            </header>
            <ReviewsNav />
            <section className="card-surface overflow-hidden">
                <div className="flex flex-wrap gap-1 border-b border-border px-3 py-2">
                    {tabs.map((item) => (
                        <button
                            key={item}
                            type="button"
                            onClick={() => setTab(item)}
                            className={`rounded px-2.5 py-1 text-sm ${tab === item ? "bg-secondary font-medium" : "text-muted-foreground hover:text-foreground"}`}
                        >
                            {item === "all" ? "All" : item}
                        </button>
                    ))}
                    <span className="ml-auto self-center text-xs text-muted-foreground">
                        {rows.length} reviews
                    </span>
                </div>
                {notice && (
                    <p
                        role="status"
                        className="border-b border-border px-4 py-2 text-sm text-success"
                    >
                        {notice}
                    </p>
                )}
                {loading ? (
                    <div className="flex justify-center gap-2 p-12 text-sm text-muted-foreground">
                        <RefreshCw className="size-4 animate-spin" />
                        Loading reviews…
                    </div>
                ) : error ? (
                    <div role="alert" className="p-6 text-sm text-danger">
                        {error}
                    </div>
                ) : rows.length === 0 ? (
                    <div className="p-12 text-center">
                        <p className="text-sm font-medium">No reviews in this view</p>
                        <Link
                            to="/reviews/upload"
                            className="mt-2 inline-block text-sm text-primary"
                        >
                            Upload files for review
                        </Link>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                            <thead className="border-b border-border text-xs text-muted-foreground">
                                <tr>
                                    {[
                                        "Review",
                                        "Project",
                                        "Author",
                                        "Findings",
                                        "Status",
                                        "Updated",
                                        "",
                                    ].map((heading, index) => (
                                        <th
                                            key={`${heading}-${index}`}
                                            className="px-4 py-2 font-medium"
                                        >
                                            {heading}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                                {rows.map((review) => {
                                    const project = projects.find(
                                        (item) =>
                                            item._id === (review.project?._id || review.project)
                                    );
                                    const canDelete =
                                        String(
                                            project?.createdBy?._id || project?.createdBy || ""
                                        ) === userId;
                                    return (
                                        <tr key={review._id} className="hover:bg-surface">
                                            <td className="px-4 py-3">
                                                <Link
                                                    to={`/reviews/${review._id}`}
                                                    className="font-medium hover:text-primary"
                                                >
                                                    {review.title}
                                                </Link>
                                                <div className="mt-0.5 max-w-sm truncate text-xs text-muted-foreground">
                                                    {review.description}
                                                </div>
                                            </td>
                                            <td className="px-4 py-3">{project?.name || "—"}</td>
                                            <td className="px-4 py-3">
                                                {review.createdBy?.name || "—"}
                                            </td>
                                            <td className="px-4 py-3 tabular-nums">
                                                {review.aiReview?.issues?.length || 0}
                                            </td>
                                            <td className="px-4 py-3">
                                                <span className="rounded-full bg-secondary px-2 py-1 text-xs">
                                                    {review.status}
                                                </span>
                                            </td>
                                            <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
                                                {new Date(
                                                    review.updatedAt || review.createdAt
                                                ).toLocaleDateString()}
                                            </td>
                                            <td className="px-3 py-3">
                                                {canDelete && (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            deleteReview(review, project)
                                                        }
                                                        disabled={deletingId === review._id}
                                                        aria-label={`Delete review ${review.title}`}
                                                        title="Delete review"
                                                        className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs text-danger hover:bg-danger-soft disabled:opacity-50"
                                                    >
                                                        <Trash2 className="size-3.5" />
                                                        {deletingId === review._id
                                                            ? "Deleting…"
                                                            : "Delete"}
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        </div>
    );
}

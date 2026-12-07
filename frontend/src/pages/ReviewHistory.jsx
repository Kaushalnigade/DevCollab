import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { RefreshCw, History as HistoryIcon } from "lucide-react";
import api from "../services/api";
import ReviewsNav from "../components/ReviewsNav";
export default function ReviewHistory() {
    const [rows, setRows] = useState([]),
        [loading, setLoading] = useState(true),
        [error, setError] = useState("");
    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const projects = (await api.get("/projects")).data || [];
                const reviews = (
                    await Promise.all(projects.map((p) => api.get(`/reviews/project/${p._id}`)))
                ).flatMap((r) => r.data || []);
                const histories = await Promise.all(
                    reviews.map(async (review) => {
                        try {
                            const response = await api.get(`/ai/history/${review._id}`);
                            return (response.data.history || []).map((entry) => ({
                                ...entry,
                                review,
                            }));
                        } catch {
                            return [];
                        }
                    })
                );
                if (!cancelled)
                    setRows(
                        histories
                            .flat()
                            .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
                    );
            } catch (e) {
                if (!cancelled)
                    setError(e.response?.data?.message || "Could not load review history.");
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, []);
    return (
        <div>
            <header className="mb-5">
                <h1 className="text-2xl font-semibold">Review history</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                    Past AI review runs across your projects
                </p>
            </header>
            <ReviewsNav />
            <section className="card-surface overflow-hidden">
                {loading ? (
                    <div className="flex justify-center gap-2 p-12 text-sm text-muted-foreground">
                        <RefreshCw className="size-4 animate-spin" />
                        Loading history…
                    </div>
                ) : error ? (
                    <div role="alert" className="p-6 text-sm text-danger">
                        {error}
                    </div>
                ) : rows.length === 0 ? (
                    <div className="p-12 text-center">
                        <HistoryIcon className="mx-auto size-6 text-muted-foreground" />
                        <p className="mt-3 text-sm font-medium">No AI review history yet</p>
                        <p className="mt-1 text-sm text-muted-foreground">
                            Completed AI reviews will appear here.
                        </p>
                        <Link
                            to="/reviews/upload"
                            className="mt-3 inline-block text-sm text-primary"
                        >
                            Upload files for review
                        </Link>
                    </div>
                ) : (
                    <ul className="divide-y divide-border">
                        {rows.map((item) => (
                            <li
                                key={item._id}
                                className="flex flex-wrap items-center gap-3 px-4 py-3"
                            >
                                <div className="min-w-0 flex-1">
                                    <Link
                                        to={`/reviews/${item.review._id}`}
                                        className="text-sm font-medium hover:text-primary"
                                    >
                                        {item.review.title}
                                    </Link>
                                    <p className="mt-0.5 text-xs text-muted-foreground">
                                        {item.file?.originalName || "Source file"} ·{" "}
                                        {item.reviewedBy?.name || "Reviewer"}
                                    </p>
                                </div>
                                <span className="text-xs text-muted-foreground">
                                    {new Date(item.createdAt).toLocaleString()}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </div>
    );
}

import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CalendarDays,
  FileCode2,
  FolderKanban,
  GitPullRequest,
  LoaderCircle,
  UploadCloud,
  Users,
} from "lucide-react";
import api from "../services/api";

const dateLabel = (value) => value ? new Date(value).toLocaleString() : "";
const sizeLabel = (value = 0) => value < 1024 ? `${value} B` : value < 1024 * 1024 ? `${(value / 1024).toFixed(1)} KB` : `${(value / (1024 * 1024)).toFixed(1)} MB`;
const statusTone = { Open: "bg-info-soft text-info", Approved: "bg-success-soft text-success", "Changes Requested": "bg-warning-soft text-warning", Merged: "bg-secondary text-secondary-foreground" };

export default function ProjectDetails() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const [project, setProject] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError("");
      try {
        const [projectResponse, reviewResponse, fileResponse] = await Promise.all([
          api.get(`/projects/${projectId}`),
          api.get(`/reviews/project/${projectId}`),
          api.get(`/files/project/${projectId}`),
        ]);
        if (cancelled) return;
        setProject(projectResponse.data);
        setReviews(reviewResponse.data || []);
        setFiles(fileResponse.data.files || []);
      } catch (err) {
        if (!cancelled) setError(err.response?.data?.message || "Could not load this project.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [projectId]);

  if (loading) return <div className="flex min-h-64 items-center justify-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" /> Loading project…</div>;
  if (error || !project) return <div className="mx-auto max-w-2xl rounded-md border border-danger/30 bg-danger-soft p-5 text-sm text-danger"><p>{error || "Project not found."}</p><button onClick={() => navigate("/projects")} className="mt-3 inline-flex items-center gap-2 font-medium underline"><ArrowLeft className="size-4" /> Back to projects</button></div>;

  return <div className="space-y-6">
    <Link to="/projects" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> All projects</Link>
    <header className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-medium uppercase tracking-wider text-primary">{project.team?.name || "Project workspace"}</p><h1 className="mt-1 text-2xl font-semibold">{project.name}</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{project.description || "No project description yet."}</p><div className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground"><span className="inline-flex items-center gap-1.5"><Users className="size-3.5" />{project.team?.name || "Team"}</span><span className="inline-flex items-center gap-1.5"><CalendarDays className="size-3.5" />Created {dateLabel(project.createdAt)}</span></div></div><Link to="/reviews/upload" className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"><UploadCloud className="size-4" /> New review</Link></header>
    <div className="grid gap-5 xl:grid-cols-2">
      <section className="card-surface overflow-hidden"><header className="flex items-center justify-between border-b border-border px-4 py-3"><div><h2 className="inline-flex items-center gap-2 text-sm font-semibold"><GitPullRequest className="size-4 text-primary" /> Reviews</h2><p className="text-xs text-muted-foreground">{reviews.length} {reviews.length === 1 ? "review" : "reviews"}</p></div><Link to="/reviews" className="text-xs font-medium text-primary hover:underline">All reviews</Link></header>{reviews.length ? <ul className="divide-y divide-border">{reviews.map((review) => <li key={review._id}><Link to={`/reviews/${review._id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface"><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{review.title || "Untitled review"}</p><p className="mt-1 text-xs text-muted-foreground">{dateLabel(review.updatedAt || review.createdAt)} · {review.aiReview?.issues?.length || 0} findings</p></div><span className={`rounded-full px-2.5 py-1 text-xs ${statusTone[review.status] || "bg-muted text-muted-foreground"}`}>{review.status || "Open"}</span></Link></li>)}</ul> : <div className="p-8 text-center"><GitPullRequest className="mx-auto size-6 text-muted-foreground" /><p className="mt-2 text-sm font-medium">No reviews yet</p><p className="mt-1 text-xs text-muted-foreground">Start a review with files from this project.</p><Link to="/reviews/upload" className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-primary">Upload files <UploadCloud className="size-4" /></Link></div>}</section>
      <section className="card-surface overflow-hidden"><header className="flex items-center justify-between border-b border-border px-4 py-3"><div><h2 className="inline-flex items-center gap-2 text-sm font-semibold"><FileCode2 className="size-4 text-primary" /> Source files</h2><p className="text-xs text-muted-foreground">{files.length} {files.length === 1 ? "file" : "files"} in this project</p></div><FolderKanban className="size-4 text-muted-foreground" /></header>{files.length ? <ul className="divide-y divide-border">{files.map((file) => <li key={file._id} className="flex items-center gap-3 px-4 py-3"><FileCode2 className="size-4 shrink-0 text-primary" /><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{file.originalName || file.fileName}</p><p className="mt-1 text-xs text-muted-foreground">Uploaded by {file.uploadedBy?.name || "team member"} · {dateLabel(file.createdAt)}</p></div><span className="shrink-0 text-xs text-muted-foreground">{sizeLabel(file.fileSize)}</span></li>)}</ul> : <div className="p-8 text-center"><FileCode2 className="mx-auto size-6 text-muted-foreground" /><p className="mt-2 text-sm font-medium">No source files yet</p><p className="mt-1 text-xs text-muted-foreground">Upload files when you start a review.</p><Link to="/reviews/upload" className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-primary">Upload files <UploadCloud className="size-4" /></Link></div>}</section>
    </div>
  </div>;
}

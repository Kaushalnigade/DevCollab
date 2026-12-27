import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
    ArrowLeft,
    CalendarDays,
    Download,
    FileCode2,
    FolderKanban,
    GitPullRequest,
    LoaderCircle,
    Plus,
    Trash2,
    UploadCloud,
    Users,
} from "lucide-react";
import api from "../services/api";
import ConfirmationDialog from "../components/ConfirmationDialog";
import { useConfirmation } from "../hooks/useConfirmation";
import { useAuth } from "../hooks/useAuth";

const dateLabel = (value) => (value ? new Date(value).toLocaleString() : "");
const sizeLabel = (value = 0) =>
    value < 1024
        ? `${value} B`
        : value < 1024 * 1024
          ? `${(value / 1024).toFixed(1)} KB`
          : `${(value / (1024 * 1024)).toFixed(1)} MB`;
const statusTone = {
    Open: "bg-info-soft text-info",
    Approved: "bg-success-soft text-success",
    "Changes Requested": "bg-warning-soft text-warning",
    Merged: "bg-secondary text-secondary-foreground",
};
const teamsForProject = (project) =>
    Array.isArray(project?.teams) && project.teams.length
        ? project.teams
        : project?.team
          ? [project.team]
          : [];
const teamId = (team) => String(team?._id || team || "");

export default function ProjectDetails() {
    const { confirmation, confirm, resolveConfirmation } = useConfirmation();
    const { projectId } = useParams();
    const { token } = useAuth();
    const navigate = useNavigate();
    const [project, setProject] = useState(null);
    const [reviews, setReviews] = useState([]);
    const [files, setFiles] = useState([]);
    const [myTeams, setMyTeams] = useState([]);
    const [selectedTeamId, setSelectedTeamId] = useState("");
    const [loading, setLoading] = useState(true);
    const [assignmentSaving, setAssignmentSaving] = useState(false);
    const [error, setError] = useState("");
    const [assignmentError, setAssignmentError] = useState("");
    const [notice, setNotice] = useState("");
    const [fileError, setFileError] = useState("");

    useEffect(() => {
        let cancelled = false;
        (async () => {
            setLoading(true);
            setError("");
            try {
                const [
                    projectResponse,
                    assignmentResponse,
                    reviewResponse,
                    fileResponse,
                    teamResponse,
                ] = await Promise.all([
                    api.get(`/projects/${projectId}`),
                    api.get(`/projects/${projectId}/teams`),
                    api.get(`/reviews/project/${projectId}`),
                    api.get(`/files/project/${projectId}`),
                    api.get("/teams"),
                ]);
                if (cancelled) return;
                setProject({ ...projectResponse.data, teams: assignmentResponse.data.teams || [] });
                setReviews(reviewResponse.data || []);
                setFiles(fileResponse.data.files || []);
                setMyTeams(teamResponse.data || []);
            } catch (err) {
                if (!cancelled)
                    setError(err.response?.data?.message || "Could not load this project.");
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [projectId, token]);

    const assignedTeams = useMemo(() => teamsForProject(project), [project]);
    const assignedIds = useMemo(() => new Set(assignedTeams.map(teamId)), [assignedTeams]);
    const memberTeamIds = useMemo(() => new Set(myTeams.map(teamId)), [myTeams]);
    const availableTeams = myTeams.filter((team) => !assignedIds.has(teamId(team)));

    const addTeam = async (event) => {
        event.preventDefault();
        if (!selectedTeamId) return;
        setAssignmentSaving(true);
        setAssignmentError("");
        setNotice("");
        try {
            const response = await api.post(`/projects/${projectId}/teams/${selectedTeamId}`);
            setProject(response.data.project);
            setSelectedTeamId("");
            setNotice("Team added to this project.");
        } catch (err) {
            setAssignmentError(err.response?.data?.message || "Could not add this team.");
        } finally {
            setAssignmentSaving(false);
        }
    };

    const downloadFile = async (file) => {
        setFileError("");
        try {
            const response = await api.get(`/files/download/${file._id}`, { responseType: "blob" });
            const url = URL.createObjectURL(response.data);
            const anchor = document.createElement("a");
            anchor.href = url;
            anchor.download = file.originalName || file.fileName;
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            URL.revokeObjectURL(url);
        } catch (err) {
            setFileError(err.response?.data?.message || "Could not download this file.");
        }
    };

    const removeTeam = async (team) => {
        const id = teamId(team);
        if (assignedTeams.length <= 1 || !memberTeamIds.has(id)) return;
        const confirmed = await confirm(
            `Remove ${team.name || "this team"} from ${project.name}? Its members will lose access to this project's reviews and files unless they belong to another assigned team.`,
            "Remove team"
        );
        if (!confirmed) return;
        setAssignmentSaving(true);
        setAssignmentError("");
        setNotice("");
        try {
            const response = await api.delete(`/projects/${projectId}/teams/${id}`);
            setProject(response.data.project);
            setNotice("Team removed from this project.");
        } catch (err) {
            setAssignmentError(err.response?.data?.message || "Could not remove this team.");
        } finally {
            setAssignmentSaving(false);
        }
    };

    if (loading)
        return (
            <div className="flex min-h-64 items-center justify-center gap-2 text-sm text-muted-foreground">
                <LoaderCircle className="size-4 animate-spin" /> Loading project…
            </div>
        );
    if (error || !project)
        return (
            <div className="mx-auto max-w-2xl rounded-md border border-danger/30 bg-danger-soft p-5 text-sm text-danger">
                <p>{error || "Project not found."}</p>
                <button
                    onClick={() => navigate("/projects")}
                    className="mt-3 inline-flex items-center gap-2 font-medium underline"
                >
                    <ArrowLeft className="size-4" /> Back to projects
                </button>
            </div>
        );

    return (
        <div className="space-y-6">
            <ConfirmationDialog request={confirmation} onResolve={resolveConfirmation} />
            <Link
                to="/projects"
                className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
            >
                <ArrowLeft className="size-4" /> All projects
            </Link>
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <p className="text-xs font-medium uppercase tracking-wider text-primary">
                        Project workspace
                    </p>
                    <h1 className="mt-1 text-2xl font-semibold">{project.name}</h1>
                    <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
                        {project.description || "No project description yet."}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                        {assignedTeams.map((team) => (
                            <span
                                key={teamId(team)}
                                className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-2.5 py-1 text-xs text-secondary-foreground"
                            >
                                <Users className="size-3.5" />
                                {team.name || "Team"}
                            </span>
                        ))}
                        <span className="inline-flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
                            <CalendarDays className="size-3.5" />
                            Created {dateLabel(project.createdAt)}
                        </span>
                    </div>
                </div>
                <Link
                    to="/reviews/upload"
                    className="inline-flex h-10 items-center gap-2 rounded-md action-primary px-4 text-sm font-medium"
                >
                    <UploadCloud className="size-4" /> New review
                </Link>
            </header>

            <section className="card-surface overflow-hidden">
                <header className="border-b border-border px-4 py-3">
                    <h2 className="inline-flex items-center gap-2 text-sm font-semibold">
                        <Users className="size-4 text-primary" /> Project teams
                    </h2>
                    <p className="mt-1 text-xs text-muted-foreground">
                        Members of any assigned team can access this project's reviews and files.
                    </p>
                </header>
                <div className="space-y-4 p-4">
                    <form onSubmit={addTeam} className="flex flex-col gap-2 sm:flex-row">
                        <label htmlFor="add-project-team" className="sr-only">
                            Choose a team to add
                        </label>
                        <select
                            id="add-project-team"
                            value={selectedTeamId}
                            onChange={(event) => setSelectedTeamId(event.target.value)}
                            disabled={assignmentSaving || availableTeams.length === 0}
                            className="h-10 min-w-0 flex-1 rounded-md border border-input bg-card px-3 text-sm"
                        >
                            <option value="">
                                {availableTeams.length
                                    ? "Select one of your teams…"
                                    : "No other teams available"}
                            </option>
                            {availableTeams.map((team) => (
                                <option key={team._id} value={team._id}>
                                    {team.name}
                                </option>
                            ))}
                        </select>
                        <button
                            type="submit"
                            disabled={assignmentSaving || !selectedTeamId}
                            className="inline-flex h-10 items-center justify-center gap-2 rounded-md action-primary px-4 text-sm font-medium"
                        >
                            {assignmentSaving ? (
                                <LoaderCircle className="size-4 animate-spin" />
                            ) : (
                                <Plus className="size-4" />
                            )}{" "}
                            Add team
                        </button>
                    </form>
                    {assignmentError && (
                        <p
                            role="alert"
                            className="rounded-md border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger"
                        >
                            {assignmentError}
                        </p>
                    )}
                    {notice && (
                        <p
                            role="status"
                            className="rounded-md border border-success/30 bg-success-soft px-3 py-2 text-sm text-success"
                        >
                            {notice}
                        </p>
                    )}
                    <ul className="divide-y divide-border rounded-md border border-border">
                        {assignedTeams.map((team) => {
                            const id = teamId(team);
                            const canRemove = assignedTeams.length > 1 && memberTeamIds.has(id);
                            return (
                                <li key={id} className="flex items-center gap-3 px-3 py-3">
                                    <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary">
                                        <Users className="size-4" />
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-sm font-medium">
                                            {team.name || "Team"}
                                        </p>
                                        <p className="text-xs text-muted-foreground">
                                            {id === teamId(project.team)
                                                ? "Primary team"
                                                : "Collaborating team"}
                                        </p>
                                    </div>
                                    {canRemove && (
                                        <button
                                            type="button"
                                            onClick={() => removeTeam(team)}
                                            disabled={assignmentSaving}
                                            title={`Remove ${team.name} from project`}
                                            aria-label={`Remove ${team.name} from project`}
                                            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs text-muted-foreground hover:bg-danger-soft hover:text-danger disabled:opacity-50"
                                        >
                                            <Trash2 className="size-3.5" /> Remove
                                        </button>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                </div>
            </section>

            <div className="grid gap-5 xl:grid-cols-2">
                <section className="card-surface overflow-hidden">
                    <header className="flex items-center justify-between border-b border-border px-4 py-3">
                        <div>
                            <h2 className="inline-flex items-center gap-2 text-sm font-semibold">
                                <GitPullRequest className="size-4 text-primary" /> Reviews
                            </h2>
                            <p className="text-xs text-muted-foreground">
                                {reviews.length} {reviews.length === 1 ? "review" : "reviews"}
                            </p>
                        </div>
                        <Link
                            to="/reviews"
                            className="text-xs font-medium text-primary hover:underline"
                        >
                            All reviews
                        </Link>
                    </header>
                    {reviews.length ? (
                        <ul className="divide-y divide-border">
                            {reviews.map((review) => (
                                <li key={review._id}>
                                    <Link
                                        to={`/reviews/${review._id}`}
                                        className="flex items-center gap-3 px-4 py-3 hover:bg-surface"
                                    >
                                        <div className="min-w-0 flex-1">
                                            <p className="truncate text-sm font-medium">
                                                {review.title || "Untitled review"}
                                            </p>
                                            <p className="mt-1 text-xs text-muted-foreground">
                                                {dateLabel(review.updatedAt || review.createdAt)} ·{" "}
                                                {review.aiReview?.issues?.length || 0} findings
                                            </p>
                                        </div>
                                        <span
                                            className={`rounded-full px-2.5 py-1 text-xs ${statusTone[review.status] || "bg-muted text-muted-foreground"}`}
                                        >
                                            {review.status || "Open"}
                                        </span>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <div className="p-8 text-center">
                            <GitPullRequest className="mx-auto size-6 text-muted-foreground" />
                            <p className="mt-2 text-sm font-medium">No reviews yet</p>
                            <p className="mt-1 text-xs text-muted-foreground">
                                Start a review with files from this project.
                            </p>
                            <Link
                                to="/reviews/upload"
                                className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-primary"
                            >
                                Upload files <UploadCloud className="size-4" />
                            </Link>
                        </div>
                    )}
                </section>
                <section className="card-surface overflow-hidden">
                    <header className="flex items-center justify-between border-b border-border px-4 py-3">
                        <div>
                            <h2 className="inline-flex items-center gap-2 text-sm font-semibold">
                                <FileCode2 className="size-4 text-primary" /> Source files
                            </h2>
                            <p className="text-xs text-muted-foreground">
                                {files.length} {files.length === 1 ? "file" : "files"} in this
                                project
                            </p>
                        </div>
                        <FolderKanban className="size-4 text-muted-foreground" />
                    </header>
                    {fileError && (
                        <p
                            role="alert"
                            className="border-b border-border px-4 py-2 text-xs text-danger"
                        >
                            {fileError}
                        </p>
                    )}
                    {files.length ? (
                        <ul className="divide-y divide-border">
                            {files.map((file) => (
                                <li key={file._id} className="flex items-center gap-3 px-4 py-3">
                                    <FileCode2 className="size-4 shrink-0 text-primary" />
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-sm font-medium">
                                            {file.originalName || file.fileName}
                                        </p>
                                        <p className="mt-1 text-xs text-muted-foreground">
                                            Uploaded by {file.uploadedBy?.name || "team member"} ·{" "}
                                            {dateLabel(file.createdAt)}
                                        </p>
                                    </div>
                                    <span className="shrink-0 text-xs text-muted-foreground">
                                        {sizeLabel(file.fileSize)}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => downloadFile(file)}
                                        aria-label={`Download ${file.originalName || file.fileName}`}
                                        title="Download source file"
                                        className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-primary"
                                    >
                                        <Download className="size-4" />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <div className="p-8 text-center">
                            <FileCode2 className="mx-auto size-6 text-muted-foreground" />
                            <p className="mt-2 text-sm font-medium">No source files yet</p>
                            <p className="mt-1 text-xs text-muted-foreground">
                                Upload files when you start a review.
                            </p>
                            <Link
                                to="/reviews/upload"
                                className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-primary"
                            >
                                Upload files <UploadCloud className="size-4" />
                            </Link>
                        </div>
                    )}
                </section>
            </div>
        </div>
    );
}

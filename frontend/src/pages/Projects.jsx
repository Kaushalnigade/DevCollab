import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
    ArrowRight,
    CalendarDays,
    FolderKanban,
    LoaderCircle,
    Pencil,
    Plus,
    Search,
    Trash2,
    Users,
    X,
} from "lucide-react";
import api from "../services/api";
import ConfirmationDialog from "../components/ConfirmationDialog";
import { useConfirmation } from "../hooks/useConfirmation";
import { useAuth } from "../hooks/useAuth";

const emptyForm = { name: "", description: "", teamIds: [] };
const EMPTY_ARRAY = [];
const dateLabel = (value) =>
    value
        ? new Date(value).toLocaleDateString(undefined, {
              year: "numeric",
              month: "short",
              day: "numeric",
          })
        : "";
const teamsForProject = (project) =>
    Array.isArray(project?.teams) && project.teams.length
        ? project.teams
        : project?.team
          ? [project.team]
          : [];
const teamId = (team) => String(team?._id || team || "");

export default function Projects() {
    const { confirmation, confirm, resolveConfirmation } = useConfirmation();
    const { token } = useAuth();
    const requestVersion = useRef(0);
    const [snapshot, setSnapshot] = useState(null);
    const currentSnapshot = snapshot?.token === token ? snapshot : null;
    const projects = currentSnapshot?.projects || EMPTY_ARRAY;
    const currentUserId = currentSnapshot?.userId;
    const teams = currentSnapshot?.teams || EMPTY_ARRAY;
    const [loadState, setLoadState] = useState({ token: null, loading: true, error: "" });
    const loading = Boolean(token) && (loadState.token !== token || loadState.loading);
    const loadError = loadState.token === token ? loadState.error : "";
    const [actionError, setActionError] = useState("");
    const error = loadError || actionError;
    const [query, setQuery] = useState("");
    const [formOpen, setFormOpen] = useState(false);
    const [editingId, setEditingId] = useState("");
    const [form, setForm] = useState(emptyForm);
    const [saving, setSaving] = useState(false);
    const [notice, setNotice] = useState("");

    const fetchProjects = useCallback(async (signal) => {
        const requestConfig = signal ? { signal } : undefined;
        const [projectResponse, teamResponse, profileResponse] = await Promise.all([
            api.get("/projects", requestConfig),
            api.get("/teams", requestConfig),
            api.get("/auth/me", requestConfig),
        ]);
        return {
            projects: projectResponse.data || [],
            teams: teamResponse.data || [],
            userId: profileResponse.data?._id,
        };
    }, []);

    useEffect(() => {
        if (!token) return undefined;
        const controller = new AbortController();
        const version = ++requestVersion.current;
        fetchProjects(controller.signal)
            .then((data) => {
                if (controller.signal.aborted || version !== requestVersion.current) return;
                setSnapshot({ token, ...data });
                setLoadState({ token, loading: false, error: "" });
            })
            .catch((err) => {
                if (controller.signal.aborted || version !== requestVersion.current) return;
                setLoadState({
                    token,
                    loading: false,
                    error: err.response?.data?.message || "Could not load projects.",
                });
            });
        return () => {
            controller.abort();
            requestVersion.current += 1;
        };
    }, [fetchProjects, token]);

    const refresh = async () => {
        const version = ++requestVersion.current;
        setActionError("");
        setLoadState({ token, loading: true, error: "" });
        try {
            const data = await fetchProjects();
            if (version !== requestVersion.current) return;
            setSnapshot({ token, ...data });
            setLoadState({ token, loading: false, error: "" });
        } catch (err) {
            if (version !== requestVersion.current) return;
            setLoadState({
                token,
                loading: false,
                error: err.response?.data?.message || "Could not load projects.",
            });
        }
    };

    const filteredProjects = useMemo(() => {
        const term = query.trim().toLowerCase();
        if (!term) return projects;
        return projects.filter((project) => {
            const names = teamsForProject(project)
                .map((team) => team?.name || "")
                .join(" ");
            return `${project.name || ""} ${project.description || ""} ${names}`
                .toLowerCase()
                .includes(term);
        });
    }, [projects, query]);

    const openCreate = () => {
        setEditingId("");
        setForm({ ...emptyForm, teamIds: teams.length === 1 ? [teams[0]._id] : [] });
        setFormOpen(true);
        setNotice("");
        setActionError("");
    };

    const openEdit = (project) => {
        setEditingId(project._id);
        setForm({ name: project.name || "", description: project.description || "", teamIds: [] });
        setFormOpen(true);
        setNotice("");
        setActionError("");
    };

    const closeForm = () => {
        setFormOpen(false);
        setEditingId("");
        setForm(emptyForm);
    };

    const toggleTeam = (selectedId) => {
        setForm((current) => ({
            ...current,
            teamIds: current.teamIds.includes(selectedId)
                ? current.teamIds.filter((id) => id !== selectedId)
                : [...current.teamIds, selectedId],
        }));
    };

    const saveProject = async (event) => {
        event.preventDefault();
        setSaving(true);
        setActionError("");
        setNotice("");
        try {
            const payload = { name: form.name.trim(), description: form.description.trim() };
            if (editingId) {
                await api.patch(`/projects/${editingId}`, payload);
                setNotice("Project updated.");
            } else {
                await api.post("/projects", { ...payload, teamIds: form.teamIds });
                setNotice("Project created.");
            }
            closeForm();
            refresh();
        } catch (err) {
            setActionError(err.response?.data?.message || "Could not save this project.");
        } finally {
            setSaving(false);
        }
    };

    const removeProject = async (project) => {
        const confirmed = await confirm(
            `Delete “${project.name}”? Only an empty project can be deleted.`,
            "Delete project"
        );
        if (!confirmed) return;
        setActionError("");
        try {
            await api.delete(`/projects/${project._id}`);
            setSnapshot((current) =>
                current?.token === token
                    ? {
                          ...current,
                          projects: current.projects.filter((item) => item._id !== project._id),
                      }
                    : current
            );
            setNotice("Project deleted.");
        } catch (err) {
            setActionError(err.response?.data?.message || "Could not delete this project.");
        }
    };

    const teamCounts = useMemo(() => {
        const counts = new Set();
        projects.forEach((project) =>
            teamsForProject(project).forEach((team) => counts.add(teamId(team)))
        );
        counts.delete("");
        return counts.size;
    }, [projects]);

    return (
        <div className="space-y-6">
            <ConfirmationDialog request={confirmation} onResolve={resolveConfirmation} />
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <p className="text-xs font-medium uppercase tracking-wider text-primary">
                        Workspace
                    </p>
                    <h1 className="mt-1 text-2xl font-semibold">Projects</h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Organize code reviews and source files across your teams.
                    </p>
                </div>
                <button
                    type="button"
                    onClick={openCreate}
                    disabled={teams.length === 0}
                    className="inline-flex h-10 items-center gap-2 rounded-md action-primary px-4 text-sm font-medium"
                >
                    <Plus className="size-4" /> New project
                </button>
            </header>

            <section className="grid gap-3 sm:grid-cols-2">
                <div className="card-surface flex items-center gap-3 p-4">
                    <span className="flex size-10 items-center justify-center rounded-md bg-primary-soft text-primary">
                        <FolderKanban className="size-5" />
                    </span>
                    <div>
                        <p className="text-xs text-muted-foreground">Projects</p>
                        <p className="text-xl font-semibold">{projects.length}</p>
                    </div>
                </div>
                <div className="card-surface flex items-center gap-3 p-4">
                    <span className="flex size-10 items-center justify-center rounded-md bg-secondary text-secondary-foreground">
                        <Users className="size-5" />
                    </span>
                    <div>
                        <p className="text-xs text-muted-foreground">Teams with projects</p>
                        <p className="text-xl font-semibold">{teamCounts}</p>
                    </div>
                </div>
            </section>

            {formOpen && (
                <section className="card-surface overflow-hidden">
                    <header className="flex items-start justify-between border-b border-border px-4 py-3">
                        <div>
                            <h2 className="text-sm font-semibold">
                                {editingId ? "Edit project" : "Create a project"}
                            </h2>
                            <p className="text-xs text-muted-foreground">
                                {editingId
                                    ? "Update the project name or description."
                                    : "Choose one or more teams to collaborate on this project."}
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={closeForm}
                            aria-label="Close project form"
                            className="rounded p-1 text-muted-foreground hover:bg-accent"
                        >
                            <X className="size-4" />
                        </button>
                    </header>
                    <form onSubmit={saveProject} className="grid gap-4 p-4 md:grid-cols-2">
                        <div className="space-y-1.5">
                            <label htmlFor="project-name" className="text-sm font-medium">
                                Project name
                            </label>
                            <input
                                id="project-name"
                                required
                                maxLength={100}
                                value={form.name}
                                onChange={(event) =>
                                    setForm((current) => ({ ...current, name: event.target.value }))
                                }
                                placeholder="For example, API Platform"
                                className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                            />
                        </div>
                        {!editingId && (
                            <fieldset className="space-y-2">
                                <legend className="text-sm font-medium">Teams</legend>
                                <p className="text-xs text-muted-foreground">
                                    You must belong to each selected team.
                                </p>
                                <div className="max-h-44 space-y-1 overflow-y-auto rounded-md border border-border p-2">
                                    {teams.map((team) => (
                                        <label
                                            key={team._id}
                                            className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-surface"
                                        >
                                            <input
                                                type="checkbox"
                                                checked={form.teamIds.includes(team._id)}
                                                onChange={() => toggleTeam(team._id)}
                                                className="size-4 accent-primary"
                                            />
                                            {team.name}
                                        </label>
                                    ))}
                                </div>
                                <p className="text-xs text-muted-foreground">
                                    {form.teamIds.length}{" "}
                                    {form.teamIds.length === 1 ? "team" : "teams"} selected
                                </p>
                            </fieldset>
                        )}
                        <div className="space-y-1.5 md:col-span-2">
                            <label htmlFor="project-description" className="text-sm font-medium">
                                Description{" "}
                                <span className="font-normal text-muted-foreground">
                                    (optional)
                                </span>
                            </label>
                            <textarea
                                id="project-description"
                                maxLength={1000}
                                rows={3}
                                value={form.description}
                                onChange={(event) =>
                                    setForm((current) => ({
                                        ...current,
                                        description: event.target.value,
                                    }))
                                }
                                placeholder="What is this project for?"
                                className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
                            />
                        </div>
                        <div className="flex justify-end gap-2 md:col-span-2">
                            <button
                                type="button"
                                onClick={closeForm}
                                className="h-9 rounded-md border border-border px-3 text-sm hover:bg-accent"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={
                                    saving ||
                                    !form.name.trim() ||
                                    (!editingId && !form.teamIds.length)
                                }
                                className="inline-flex h-9 items-center gap-2 rounded-md action-primary px-3 text-sm font-medium"
                            >
                                {saving && <LoaderCircle className="size-4 animate-spin" />}
                                {editingId ? "Save changes" : "Create project"}
                            </button>
                        </div>
                    </form>
                </section>
            )}

            {notice && (
                <p
                    role="status"
                    className="rounded-md border border-success/30 bg-success-soft px-4 py-3 text-sm text-success"
                >
                    {notice}
                </p>
            )}
            {error && (
                <div
                    role="alert"
                    className="flex items-center justify-between gap-3 rounded-md border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger"
                >
                    <span>{error}</span>
                    <button type="button" onClick={refresh} className="font-medium underline">
                        Retry
                    </button>
                </div>
            )}

            <section className="card-surface overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
                    <div>
                        <h2 className="text-sm font-semibold">Your projects</h2>
                        <p className="text-xs text-muted-foreground">
                            Projects shared with your teams
                        </p>
                    </div>
                    <label className="relative w-full sm:w-64">
                        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                        <input
                            aria-label="Search projects"
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            placeholder="Search projects…"
                            className="h-9 w-full rounded-md border border-input bg-card pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                        />
                    </label>
                </div>
                {loading ? (
                    <div className="flex items-center justify-center gap-2 p-12 text-sm text-muted-foreground">
                        <LoaderCircle className="size-4 animate-spin" /> Loading projects…
                    </div>
                ) : filteredProjects.length ? (
                    <div className="grid gap-4 p-4 md:grid-cols-2 xl:grid-cols-3">
                        {filteredProjects.map((project) => (
                            <article
                                key={project._id}
                                className="card-surface flex min-h-56 flex-col p-4"
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <Link
                                        to={`/projects/${project._id}`}
                                        className="min-w-0 flex-1"
                                    >
                                        <span className="flex size-10 items-center justify-center rounded-md bg-primary-soft text-primary">
                                            <FolderKanban className="size-5" />
                                        </span>
                                        <h3 className="mt-3 truncate text-base font-semibold hover:text-primary">
                                            {project.name}
                                        </h3>
                                    </Link>
                                    <div className="flex shrink-0 gap-1">
                                        <button
                                            type="button"
                                            onClick={() => openEdit(project)}
                                            aria-label={`Edit ${project.name}`}
                                            title="Edit project"
                                            className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-foreground"
                                        >
                                            <Pencil className="size-4" />
                                        </button>
                                        {currentUserId &&
                                            String(project.createdBy?._id ?? project.createdBy) ===
                                                currentUserId && (
                                                <button
                                                    type="button"
                                                    onClick={() => removeProject(project)}
                                                    aria-label={`Delete ${project.name}`}
                                                    title="Delete project"
                                                    className="rounded-md p-2 text-muted-foreground hover:bg-danger-soft hover:text-danger"
                                                >
                                                    <Trash2 className="size-4" />
                                                </button>
                                            )}
                                    </div>
                                </div>
                                <p className="mt-2 line-clamp-2 min-h-10 text-sm leading-5 text-muted-foreground">
                                    {project.description || "No description added yet."}
                                </p>
                                <div className="mt-auto border-t border-border pt-3">
                                    <div className="flex flex-wrap gap-1.5">
                                        {teamsForProject(project).map((team) => (
                                            <span
                                                key={teamId(team)}
                                                className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-1 text-xs text-secondary-foreground"
                                            >
                                                <Users className="size-3" />
                                                {team?.name || "Team"}
                                            </span>
                                        ))}
                                    </div>
                                    <span className="mt-2 inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                                        <CalendarDays className="size-3.5" />
                                        {dateLabel(project.createdAt)}
                                    </span>
                                </div>
                                <Link
                                    to={`/projects/${project._id}`}
                                    className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                                >
                                    Open project <ArrowRight className="size-4" />
                                </Link>
                            </article>
                        ))}
                    </div>
                ) : (
                    <div className="p-10 text-center">
                        <FolderKanban className="mx-auto size-7 text-muted-foreground" />
                        <p className="mt-3 text-sm font-medium">
                            {query ? "No matching projects" : "No projects yet"}
                        </p>
                        <p className="mt-1 text-sm text-muted-foreground">
                            {teams.length
                                ? "Create a project to organize reviews and source files."
                                : "Create a team first, then add a project to it."}
                        </p>
                        {teams.length ? (
                            <button
                                type="button"
                                onClick={openCreate}
                                className="mt-4 inline-flex h-9 items-center gap-2 rounded-md action-primary px-3 text-sm font-medium"
                            >
                                <Plus className="size-4" /> New project
                            </button>
                        ) : (
                            <Link
                                to="/teams"
                                className="mt-4 inline-flex h-9 items-center gap-2 rounded-md action-primary px-3 text-sm font-medium"
                            >
                                Go to teams <ArrowRight className="size-4" />
                            </Link>
                        )}
                    </div>
                )}
            </section>
        </div>
    );
}

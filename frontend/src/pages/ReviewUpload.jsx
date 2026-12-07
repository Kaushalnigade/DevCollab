import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
    UploadCloud,
    FileCode2,
    X,
    LoaderCircle,
    CheckCircle2,
    Sparkles,
    ArrowRight,
    AlertTriangle,
} from "lucide-react";
import api from "../services/api";
import ReviewsNav from "../components/ReviewsNav";
import { useAuth } from "../hooks/useAuth";
import { validateAiReviewFile } from "../utils/aiReviewValidation";

const MAX_FILES = 20;
const UPLOAD_MAX_SIZE = 1024 * 1024;
const RETRYABLE_STATUSES = new Set([408, 429, 500, 502, 503, 504]);
const allowed =
    /\.(js|jsx|ts|tsx|py|java|go|json|c|cpp|cs|html|css|sql|php|rb|rs|swift|kt|sh|yaml|yml|md)$/i;

const projectTeams = (project) =>
    Array.isArray(project?.teams) && project.teams.length
        ? project.teams
        : project?.team
          ? [project.team]
          : [];

const teamId = (team) => String(team?._id || team || "");
const fileKey = (file) => [file.name, file.size, file.lastModified || 0].join("::");
const uploadKey = (sessionId, file) => sessionId + ":" + file.name + ":" + file.size;
const getLimitLabel = (value) =>
    Number.isInteger(value) ? String(value) : String(Number(value.toFixed(1)));

function ReviewUploadSession({ token }) {
    const [projectsLoading, setProjectsLoading] = useState(true);
    const [projects, setProjects] = useState([]);
    const [selection, setSelection] = useState("");
    const [files, setFiles] = useState([]);
    const [review, setReview] = useState(null);
    const [uploadSessionId, setUploadSessionId] = useState(
        () => sessionStorage.getItem("dc-review-upload-session") || ""
    );
    const [uploaded, setUploaded] = useState([]);
    const [phase, setPhase] = useState("idle");
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [aiLimits, setAiLimits] = useState(null);
    const [aiLimitsLoading, setAiLimitsLoading] = useState(true);
    const [aiLimitsError, setAiLimitsError] = useState("");
    const [validationByFile, setValidationByFile] = useState({});
    const [aiRetryableFailure, setAiRetryableFailure] = useState(false);
    const [permanentFailedFileId, setPermanentFailedFileId] = useState(null);
    const [retryAvailableAt, setRetryAvailableAt] = useState(null);
    const [retryCountdown, setRetryCountdown] = useState(0);
    const input = useRef(null);

    const choices = useMemo(
        () =>
            projects.flatMap((project) =>
                projectTeams(project).map((team) => ({
                    key: project._id + "::" + teamId(team),
                    project,
                    team,
                }))
            ),
        [projects]
    );
    const selected = choices.find((choice) => choice.key === selection);

    useEffect(() => {
        let cancelled = false;

        if (!token) return undefined;

        api.get("/projects")
            .then((response) => {
                if (cancelled) {
                    return;
                }

                const rows = response.data || [];
                setProjects(rows);
                const savedSelection = sessionStorage.getItem("dc-review-upload-selection") || "";
                const selectionExists = rows.some((project) =>
                    projectTeams(project).some(
                        (team) => project._id + "::" + teamId(team) === savedSelection
                    )
                );

                if (selectionExists) {
                    setSelection(savedSelection);
                }
            })
            .catch((requestError) => {
                if (!cancelled) {
                    setError(requestError.response?.data?.message || "Could not load projects.");
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setProjectsLoading(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [token]);

    useEffect(() => {
        let cancelled = false;
        api.get("/config/ai-review-limits")
            .then((response) => {
                const { maxFileSizeKB, maxLines } = response.data || {};
                if (
                    !Number.isFinite(maxFileSizeKB) ||
                    maxFileSizeKB <= 0 ||
                    !Number.isSafeInteger(maxLines) ||
                    maxLines <= 0
                ) {
                    throw new Error("The server returned invalid AI review limits.");
                }

                if (!cancelled) {
                    setAiLimits({ maxFileSizeKB, maxLines });
                }
            })
            .catch((requestError) => {
                if (!cancelled) {
                    setAiLimits(null);
                    setAiLimitsError(
                        requestError.response?.data?.message ||
                            "AI review limits could not be loaded. Refresh this page to try again."
                    );
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setAiLimitsLoading(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        let cancelled = false;
        if (!aiLimits || files.length === 0) {
            return undefined;
        }

        Promise.all(
            files.map(async (file) => [fileKey(file), await validateAiReviewFile(file, aiLimits)])
        ).then((results) => {
            if (!cancelled) {
                setValidationByFile(Object.fromEntries(results));
            }
        });

        return () => {
            cancelled = true;
        };
    }, [files, aiLimits]);

    useEffect(() => {
        if (retryAvailableAt === null) {
            return undefined;
        }

        const updateCountdown = () => {
            const secondsRemaining = Math.max(0, Math.ceil((retryAvailableAt - Date.now()) / 1000));
            setRetryCountdown(secondsRemaining);

            if (secondsRemaining === 0) {
                setRetryAvailableAt(null);
            }
        };

        updateCountdown();
        const intervalId = window.setInterval(updateCountdown, 1000);
        return () => window.clearInterval(intervalId);
    }, [retryAvailableAt]);

    const validationRows = files.map((file) => ({
        file,
        validation: validationByFile[fileKey(file)] || {
            status: aiLimits ? "checking" : "unavailable",
            lineCount: null,
            errors: [],
        },
    }));
    const invalidFileCount = validationRows.filter(
        ({ validation }) => validation.status === "invalid"
    ).length;
    const validationPending =
        aiLimitsLoading ||
        !aiLimits ||
        validationRows.some(({ validation }) => validation.status === "checking");
    const uploadedKeys = new Set(uploaded.map((file) => file.clientUploadId).filter(Boolean));
    const pendingFiles = uploadSessionId
        ? files.filter((file) => !uploadedKeys.has(uploadKey(uploadSessionId, file)))
        : files;
    const permanentFailureStillSelected = uploaded.some(
        (file) => file._id === permanentFailedFileId
    );
    const canStartAiReview =
        Boolean(review) &&
        uploaded.length > 0 &&
        pendingFiles.length === 0 &&
        !validationPending &&
        invalidFileCount === 0 &&
        !permanentFailureStillSelected &&
        phase !== "uploading" &&
        phase !== "reviewing" &&
        !(phase === "failed-ai" && retryCountdown > 0);

    const clearAiFailure = () => {
        setError("");
        setAiRetryableFailure(false);
        setRetryAvailableAt(null);
        setRetryCountdown(0);
    };

    const addFiles = (incoming) => {
        if (phase === "uploading" || phase === "reviewing") {
            setNotice("Wait for the current action to finish before adding files.");
            return;
        }

        setNotice("");
        clearAiFailure();

        const next = [...files];
        let rejectedAny = false;

        for (const file of Array.from(incoming)) {
            if (next.length >= MAX_FILES) {
                setNotice("You can select up to " + MAX_FILES + " files.");
                break;
            }

            if (!allowed.test(file.name)) {
                setNotice(file.name + " is not a supported source file.");
                rejectedAny = true;
                continue;
            }

            if (file.size > UPLOAD_MAX_SIZE) {
                setNotice(file.name + " exceeds the 1 MB upload limit.");
                rejectedAny = true;
                continue;
            }

            if (!next.some((existing) => fileKey(existing) === fileKey(file))) {
                next.push(file);
            }
        }

        setFiles(next);
        if (review && uploaded.length > 0) {
            setPhase("uploaded");
        } else if (!review) {
            setPhase("idle");
            setUploaded([]);
        }

        if (rejectedAny) {
            setError("");
        }
    };

    const removeFile = (file) => {
        const removedKey = fileKey(file);
        const clientUploadId = uploadSessionId ? uploadKey(uploadSessionId, file) : null;
        const removedUploadedFile = uploaded.find((item) => item.clientUploadId === clientUploadId);

        setFiles((current) => current.filter((item) => fileKey(item) !== removedKey));
        setValidationByFile((current) => {
            const next = { ...current };
            delete next[removedKey];
            return next;
        });

        if (clientUploadId) {
            setUploaded((current) =>
                current.filter((item) => item.clientUploadId !== clientUploadId)
            );
        }
        if (removedUploadedFile?._id === permanentFailedFileId) {
            setPermanentFailedFileId(null);
        }

        clearAiFailure();
        setNotice("");
        setPhase(review && uploaded.length > 1 ? "uploaded" : "idle");
    };

    const clearAll = () => {
        setFiles([]);
        setValidationByFile({});
        setUploaded([]);
        setReview(null);
        setUploadSessionId("");
        setPermanentFailedFileId(null);
        sessionStorage.removeItem("dc-review-upload-session");
        setPhase("idle");
        setNotice("");
        clearAiFailure();
    };

    const upload = async () => {
        if (!selected || pendingFiles.length === 0) {
            return;
        }

        const { project, team } = selected;
        const selectedTeamId = teamId(team);
        if (!projectTeams(project).some((assigned) => teamId(assigned) === selectedTeamId)) {
            setError("Choose a team assigned to this project.");
            return;
        }

        setPhase("uploading");
        setError("");
        setNotice("");

        try {
            let sessionId = uploadSessionId;
            if (!sessionId) {
                sessionId = crypto.randomUUID();
                setUploadSessionId(sessionId);
                sessionStorage.setItem("dc-review-upload-session", sessionId);
            }

            let activeReview = review;
            if (!activeReview) {
                const title =
                    files.length === 1
                        ? files[0].name.replace(/\.[^.]+$/, "")
                        : files[0].name + " and " + (files.length - 1) + " more";
                activeReview = (
                    await api.post("/reviews", {
                        title,
                        description: "Source files: " + files.map((file) => file.name).join(", "),
                        projectId: project._id,
                        teamId: selectedTeamId,
                        clientRequestId: sessionId,
                    })
                ).data;
                setReview(activeReview);
            }

            const saved = [...uploaded];
            for (const file of pendingFiles) {
                const clientUploadId = uploadKey(sessionId, file);
                const form = new FormData();
                form.append("projectId", project._id);
                form.append("teamId", selectedTeamId);
                form.append("clientUploadId", clientUploadId);
                form.append("file", file);

                const response = await api.post("/files/upload", form);
                saved.push(response.data.file);
                setUploaded([...saved]);
            }

            setUploaded(saved);
            setPhase("uploaded");
        } catch (requestError) {
            setPhase("failed");
            setError(
                requestError.response?.data?.message ||
                    "Upload failed. Your review and completed uploads are saved; retry to continue."
            );
        }
    };

    const runReview = async () => {
        if (!canStartAiReview) {
            return;
        }

        setPhase("reviewing");
        setError("");
        setAiRetryableFailure(false);
        setRetryAvailableAt(null);

        let currentFile = null;
        try {
            for (const file of uploaded) {
                currentFile = file;
                await api.post("/ai/files/" + file._id + "/reviews/" + review._id);
            }
            setPermanentFailedFileId(null);
            setPhase("done");
        } catch (requestError) {
            const status = requestError.response?.status;
            const retryable = !requestError.response || RETRYABLE_STATUSES.has(status);
            setPhase("failed-ai");
            setError(
                requestError.response?.data?.message ||
                    (retryable
                        ? "The AI review could not be completed. Check your connection and retry shortly."
                        : "AI review failed because the request could not be processed. Remove or replace the affected file before continuing.")
            );
            setAiRetryableFailure(retryable);

            if (!retryable && currentFile) {
                setPermanentFailedFileId(currentFile._id);
            }
            if (retryable) {
                const cooldownMs = status === 429 ? 30000 : status === 503 ? 15000 : 10000;
                setRetryCountdown(Math.ceil(cooldownMs / 1000));
                setRetryAvailableAt(Date.now() + cooldownMs);
            }
        }
    };

    const formatBytes = (bytes) =>
        bytes < 1024 ? bytes + " B" : (bytes / 1024).toFixed(1) + " KB";
    const uploadButtonVisible =
        pendingFiles.length > 0 && phase !== "uploading" && phase !== "reviewing";
    const uploadButtonText =
        phase === "failed" ? "Retry upload" : review ? "Upload added files" : "Upload files";
    const startButtonText = phase === "failed-ai" ? "Retry AI review" : "Start AI review";
    return (
        <div>
            <header className="mb-5">
                <h1 className="text-2xl font-semibold">Upload for review</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                    Add source files to a project and let AI review them
                </p>
            </header>

            <ReviewsNav />

            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
                <div className="space-y-5">
                    <section className="card-surface">
                        <header className="border-b border-border px-4 py-3">
                            <h2 className="text-sm font-semibold">1. Project and team</h2>
                            <p className="text-xs text-muted-foreground">
                                Each team on a shared project has its own upload option
                            </p>
                        </header>
                        <div className="p-4">
                            <label
                                htmlFor="project-select"
                                className="mb-1.5 block text-sm font-medium"
                            >
                                Project · team
                            </label>
                            <select
                                id="project-select"
                                disabled={
                                    projectsLoading ||
                                    Boolean(review) ||
                                    phase === "uploading" ||
                                    phase === "reviewing"
                                }
                                value={selection}
                                onChange={(event) => {
                                    setSelection(event.target.value);
                                    sessionStorage.setItem(
                                        "dc-review-upload-selection",
                                        event.target.value
                                    );
                                    sessionStorage.removeItem("dc-review-upload-session");
                                    setReview(null);
                                    setUploadSessionId("");
                                    setUploaded([]);
                                    setFiles([]);
                                    setValidationByFile({});
                                    setPermanentFailedFileId(null);
                                    setPhase("idle");
                                    setNotice("");
                                    clearAiFailure();
                                }}
                                className="h-10 w-full max-w-sm rounded-md border border-input bg-card px-3 text-sm"
                            >
                                <option value="">
                                    {projectsLoading
                                        ? "Loading projects…"
                                        : "Select a project and team…"}
                                </option>
                                {choices.map(({ key, project, team }) => (
                                    <option key={key} value={key}>
                                        {project.name} · {team.name || "Team"}
                                    </option>
                                ))}
                            </select>
                            {!projectsLoading && choices.length === 0 && (
                                <p className="mt-2 text-xs text-muted-foreground">
                                    No projects are available for your account. Join a team or
                                    create a project first.
                                </p>
                            )}
                            {selected && (
                                <p className="mt-2 text-xs text-muted-foreground">
                                    This upload will be saved under{" "}
                                    <span className="font-medium text-foreground">
                                        {selected.project.name}
                                    </span>{" "}
                                    for{" "}
                                    <span className="font-medium text-foreground">
                                        {selected.team.name || "Team"}
                                    </span>
                                    .
                                </p>
                            )}
                        </div>
                    </section>

                    <section className="card-surface">
                        <header className="flex items-center justify-between border-b border-border px-4 py-3">
                            <div>
                                <h2 className="text-sm font-semibold">2. Files</h2>
                                <p className="mt-1 text-xs text-muted-foreground">
                                    Upload limit: Up to 20 source files, 1 MB each.
                                </p>
                                <p className="text-xs text-muted-foreground">
                                    AI review limit:{" "}
                                    {aiLimitsLoading
                                        ? "Loading limits…"
                                        : aiLimits
                                          ? getLimitLabel(aiLimits.maxFileSizeKB) +
                                            " KB and " +
                                            aiLimits.maxLines +
                                            " lines per file."
                                          : "Unavailable."}
                                </p>
                            </div>
                            {files.length > 0 && (
                                <button
                                    type="button"
                                    onClick={clearAll}
                                    disabled={phase === "uploading" || phase === "reviewing"}
                                    className="text-xs text-muted-foreground hover:text-danger disabled:opacity-50"
                                >
                                    Clear all
                                </button>
                            )}
                        </header>

                        <div className="p-4">
                            <button
                                type="button"
                                onClick={() => input.current?.click()}
                                onDragOver={(event) => event.preventDefault()}
                                onDrop={(event) => {
                                    event.preventDefault();
                                    addFiles(event.dataTransfer.files);
                                }}
                                disabled={phase === "uploading" || phase === "reviewing"}
                                className="flex min-h-56 w-full flex-col items-center justify-center rounded-lg border-2 border-dashed border-border px-6 py-10 text-center hover:border-primary hover:bg-surface disabled:cursor-not-allowed disabled:opacity-60"
                            >
                                <span className="mb-3 rounded-full bg-primary-soft p-3 text-primary">
                                    <UploadCloud className="size-6" />
                                </span>
                                <span className="text-sm font-medium">Drag & drop files here</span>
                                <span className="mt-1 text-sm text-muted-foreground">
                                    or{" "}
                                    <span className="font-medium text-primary">
                                        browse your computer
                                    </span>
                                </span>
                                <span className="mt-3 text-xs text-muted-foreground">
                                    .js, .ts, .tsx, .py, .java, .go, .json and other source files
                                </span>
                            </button>

                            <input
                                ref={input}
                                type="file"
                                multiple
                                className="sr-only"
                                accept=".js,.jsx,.ts,.tsx,.py,.java,.go,.json,.c,.cpp,.cs,.html,.css,.sql,.php,.rb,.rs,.swift,.kt,.sh,.yaml,.yml,.md"
                                disabled={phase === "uploading" || phase === "reviewing"}
                                onChange={(event) => {
                                    if (event.target.files) {
                                        addFiles(event.target.files);
                                    }
                                    event.target.value = "";
                                }}
                            />

                            {notice && (
                                <p role="status" className="mt-3 text-xs text-warning">
                                    {notice}
                                </p>
                            )}
                            {aiLimitsError && (
                                <p role="alert" className="mt-3 text-xs text-danger">
                                    {aiLimitsError} Uploads remain available, but AI reviews are
                                    disabled until the limits load.
                                </p>
                            )}

                            {files.length > 0 && (
                                <ul className="mt-3 divide-y divide-border rounded-md border border-border">
                                    {validationRows.map(({ file, validation }) => (
                                        <li
                                            key={fileKey(file)}
                                            className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-start"
                                        >
                                            <div className="flex min-w-0 flex-1 items-center gap-3">
                                                <FileCode2 className="size-4 shrink-0 text-primary" />
                                                <span className="min-w-0 flex-1 truncate font-mono text-sm">
                                                    {file.name}
                                                </span>
                                                <span className="shrink-0 text-xs text-muted-foreground">
                                                    {formatBytes(file.size)}
                                                </span>
                                            </div>

                                            <div className="flex items-start gap-3 sm:w-64 sm:justify-between">
                                                <div className="min-w-0 flex-1">
                                                    {validation.status === "checking" && (
                                                        <p className="text-xs text-muted-foreground">
                                                            Checking AI review limits…
                                                        </p>
                                                    )}
                                                    {validation.status === "unavailable" && (
                                                        <p className="text-xs text-muted-foreground">
                                                            AI validation unavailable.
                                                        </p>
                                                    )}
                                                    {validation.status === "valid" && (
                                                        <p className="text-xs text-success">
                                                            {validation.lineCount} lines · eligible
                                                            for AI review
                                                        </p>
                                                    )}
                                                    {validation.errors.map((message) => (
                                                        <p
                                                            key={message}
                                                            className="mt-1 text-xs text-danger"
                                                            role="alert"
                                                        >
                                                            {message}
                                                        </p>
                                                    ))}
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => removeFile(file)}
                                                    disabled={
                                                        phase === "uploading" ||
                                                        phase === "reviewing"
                                                    }
                                                    aria-label={"Remove " + file.name}
                                                    className="shrink-0 disabled:opacity-50"
                                                >
                                                    <X className="size-4 text-muted-foreground" />
                                                </button>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </section>
                </div>

                <aside className="space-y-4">
                    <section className="card-surface">
                        <header className="border-b border-border px-4 py-3">
                            <h2 className="text-sm font-semibold">3. Review</h2>
                        </header>
                        <div className="space-y-4 p-4 text-sm">
                            <dl className="space-y-2">
                                <div className="flex justify-between gap-3">
                                    <dt className="text-muted-foreground">Project</dt>
                                    <dd className="truncate font-mono">
                                        {selected?.project.name || "—"}
                                    </dd>
                                </div>
                                <div className="flex justify-between gap-3">
                                    <dt className="text-muted-foreground">Team</dt>
                                    <dd className="truncate">{selected?.team.name || "—"}</dd>
                                </div>
                                <div className="flex justify-between gap-3">
                                    <dt className="text-muted-foreground">Files ready</dt>
                                    <dd>{files.length}</dd>
                                </div>
                                <div className="flex justify-between gap-3">
                                    <dt className="text-muted-foreground">Total size</dt>
                                    <dd>
                                        {formatBytes(
                                            files.reduce((sum, file) => sum + file.size, 0)
                                        )}
                                    </dd>
                                </div>
                            </dl>

                            {error && (
                                <div
                                    role="alert"
                                    className="rounded-md border border-danger/30 bg-danger-soft p-3 text-xs text-danger"
                                >
                                    <AlertTriangle className="mr-1 inline size-4" />
                                    {error}
                                </div>
                            )}

                            {(phase === "uploading" || phase === "reviewing") && (
                                <p className="flex items-center gap-2 text-primary">
                                    <LoaderCircle className="size-4 animate-spin" />
                                    {phase === "uploading"
                                        ? "Uploading files…"
                                        : "AI is reviewing your code…"}
                                </p>
                            )}
                            {phase === "uploaded" && (
                                <p className="text-success">
                                    <CheckCircle2 className="mr-1 inline size-4" />
                                    Files uploaded
                                </p>
                            )}
                            {phase === "done" && (
                                <p className="text-success">
                                    <CheckCircle2 className="mr-1 inline size-4" />
                                    Review complete
                                </p>
                            )}

                            {uploadButtonVisible && (
                                <button
                                    type="button"
                                    disabled={!selected || pendingFiles.length === 0}
                                    onClick={upload}
                                    className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-primary text-sm font-medium text-primary-foreground disabled:opacity-50"
                                >
                                    <UploadCloud className="size-4" />
                                    {uploadButtonText}
                                </button>
                            )}

                            {(phase === "uploaded" ||
                                (phase === "failed-ai" && aiRetryableFailure)) && (
                                <button
                                    type="button"
                                    disabled={!canStartAiReview}
                                    onClick={runReview}
                                    className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-primary text-sm font-medium text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    {phase === "reviewing" ? (
                                        <LoaderCircle className="size-4 animate-spin" />
                                    ) : (
                                        <Sparkles className="size-4" />
                                    )}
                                    {phase === "failed-ai" && retryCountdown > 0
                                        ? "Retry AI review in " + retryCountdown + "s"
                                        : startButtonText}
                                </button>
                            )}

                            {phase === "uploaded" && invalidFileCount > 0 && (
                                <p role="status" className="text-xs text-danger">
                                    Remove or replace files with AI limit errors to start an AI
                                    review.
                                </p>
                            )}
                            {aiLimitsError && (
                                <p role="status" className="text-xs text-danger">
                                    AI review is disabled while limits are unavailable.
                                </p>
                            )}
                            {phase === "failed-ai" &&
                                !aiRetryableFailure &&
                                permanentFailureStillSelected && (
                                    <p role="status" className="text-xs text-danger">
                                        Remove or replace the affected file to continue.
                                    </p>
                                )}

                            {phase === "done" && review && (
                                <Link
                                    to={"/reviews/" + review._id}
                                    className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-primary text-sm font-medium text-primary-foreground"
                                >
                                    View review results <ArrowRight className="size-4" />
                                </Link>
                            )}
                        </div>
                    </section>

                    <p className="px-1 text-xs text-muted-foreground">
                        Files are only sent when you press Upload. Results appear in Code reviews
                        once the review finishes.
                    </p>
                </aside>
            </div>
        </div>
    );
}

export default function ReviewUpload() {
    const { token } = useAuth();
    return <ReviewUploadSession key={token || "anonymous"} token={token} />;
}

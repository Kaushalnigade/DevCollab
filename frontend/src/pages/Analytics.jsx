import { useEffect, useState } from "react";
import {
    Activity,
    CheckCircle2,
    CircleAlert,
    GitPullRequest,
    Percent,
    Sparkles,
} from "lucide-react";
import {
    CompletedReviewsChart,
    CountBars,
    QualityChart,
    SeverityChart,
} from "../components/AnalyticsCharts";
import { useAuth } from "../hooks/useAuth";
import api from "../services/api";
import {
    analyticsDateError,
    analyticsPeriods,
    defaultAnalyticsFilters,
    presetDates,
    projectsForTeam,
} from "../utils/analytics";

const number = new Intl.NumberFormat();
const ratio = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 1 });
const displayDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" });
const fmtDate = (date) => displayDate.format(new Date(date + "T00:00:00Z"));
const panelClass = "rounded-xl border border-border bg-card";
const inputClass =
    "block h-10 w-full min-w-0 rounded-md border border-border bg-background px-3 text-sm";
const buttonClass =
    "rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:brightness-105";

function Metric({ label, value, suffix, hint, icon: Icon, tone }) {
    return (
        <section className={panelClass + " min-w-0 p-4"}>
            <div className="flex min-h-10 items-start justify-between gap-2">
                <h2 className="text-sm leading-5 text-muted-foreground">{label}</h2>
                <Icon className={"size-4 shrink-0 " + tone} aria-hidden="true" />
            </div>
            <p className="mt-1 text-2xl font-semibold tabular-nums sm:text-3xl">
                {value}
                {suffix && (
                    <span className="ml-1 text-xs font-normal text-muted-foreground">{suffix}</span>
                )}
            </p>
            {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
        </section>
    );
}

function Panel({ title, description, children }) {
    return (
        <section className={panelClass + " min-w-0 p-4 sm:p-5"}>
            <h2 className="font-semibold">{title}</h2>
            {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
            <div className="mt-4">{children}</div>
        </section>
    );
}

function Results({ data }) {
    const { totals, outcomes, findings, contributors, filters } = data;
    const { from, to } = filters;
    const categoryRows = findings.categories.filter(
        ({ label, count }) => count || !["Bugs", "Other"].includes(label)
    );
    const contributorPeak = Math.max(0, ...contributors.map(({ count }) => count));

    return (
        <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                <Metric
                    label="Code quality score"
                    value={findings.score === null ? "—" : number.format(findings.score)}
                    suffix={findings.score === null ? null : "/ 100"}
                    hint="AI heuristic"
                    icon={Activity}
                    tone="text-primary"
                />
                <Metric
                    label="Completed reviews"
                    value={number.format(outcomes.completed)}
                    icon={GitPullRequest}
                    tone="text-primary"
                />
                <Metric
                    label="Approved reviews"
                    value={number.format(outcomes.approved)}
                    icon={CheckCircle2}
                    tone="text-success"
                />
                <Metric
                    label="Changes requested"
                    value={number.format(outcomes.changesRequested)}
                    icon={CircleAlert}
                    tone="text-warning"
                />
                <Metric
                    label="Approval rate"
                    value={
                        outcomes.approvalRate === null
                            ? "—"
                            : ratio.format(outcomes.approvalRate / 100)
                    }
                    icon={Percent}
                    tone="text-success"
                />
                <Metric
                    label="AI-detected findings"
                    value={number.format(findings.count)}
                    icon={Sparkles}
                    tone="text-primary"
                />
            </div>

            <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                <Panel
                    title="Quality Score vs. Issues"
                    description="Severity-weighted quality and saved AI findings over time."
                >
                    <QualityChart findings={findings} from={from} to={to} />
                    {findings.scoredSamples > 0 && (
                        <p className="mt-3 text-xs text-muted-foreground">
                            Quality score uses {number.format(findings.scoredSamples)} of{" "}
                            {number.format(findings.analyzedSamples)} analyzed files or versions
                            with a recorded line count.
                        </p>
                    )}
                    <details className="mt-3 text-xs text-muted-foreground">
                        <summary className="cursor-pointer font-medium text-primary">
                            How quality is scored
                        </summary>
                        <p className="mt-2">
                            Start at 100. Subtract weighted findings per 100 analyzed lines, using a
                            100-line minimum. Critical weighs 12, high 7, medium 3 and low 1.
                            Informational and unclassified findings carry no penalty. A period
                            without measured code has no score.
                        </p>
                    </details>
                </Panel>
                <Panel
                    title="Reviews Completed"
                    description="Weekly approved and changes-requested outcomes."
                >
                    <CompletedReviewsChart outcomes={outcomes} from={from} to={to} />
                </Panel>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
                <Panel
                    title="Findings by Severity"
                    description="Share of saved AI findings by reported severity."
                >
                    <SeverityChart rows={findings.severities} total={findings.count} />
                </Panel>
                <Panel
                    title="Findings by Category"
                    description="Counts and proportions across the selected scope."
                >
                    {findings.count ? (
                        <CountBars rows={categoryRows} total={findings.count} />
                    ) : (
                        <p className="grid min-h-36 place-items-center rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
                            No AI findings for this selection.
                        </p>
                    )}
                </Panel>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
                <Panel
                    title="Contributor activity"
                    description="Up to 10 contributors, ranked by recorded review activity."
                >
                    {contributorPeak ? (
                        <CountBars
                            rows={contributors.map(({ name, ...person }) => ({
                                label: name,
                                ...person,
                            }))}
                            total={contributorPeak}
                            showShare={false}
                        />
                    ) : (
                        <p className="text-sm text-muted-foreground">
                            No contributor activity in this period.
                        </p>
                    )}
                </Panel>
                <Panel
                    title="Workspace overview"
                    description="Accessible projects and teams, with open reviews tracked separately."
                >
                    <dl className="grid grid-cols-3 gap-3">
                        {[
                            ["Projects", totals.projects],
                            ["Teams", totals.teams],
                            ["Open reviews", outcomes.open],
                        ].map(([label, value]) => (
                            <div key={label} className="min-w-0">
                                <dt className="text-sm text-muted-foreground">{label}</dt>
                                <dd className="mt-1 text-xl font-semibold tabular-nums">
                                    {number.format(value)}
                                </dd>
                            </div>
                        ))}
                    </dl>
                </Panel>
            </div>
        </>
    );
}

function AnalyticsWorkspace({ token }) {
    const [draft, setDraft] = useState(defaultAnalyticsFilters);
    const [query, setQuery] = useState(() => ({ filters: draft }));
    const [result, setResult] = useState(null);
    const [filterError, setFilterError] = useState("");
    const current = result?.query === query ? result : null;
    const options = result?.options;
    const projects = projectsForTeam(options?.projects ?? [], draft.teamId);

    useEffect(() => {
        if (!token) return;
        const controller = new AbortController();
        const { projectId, teamId, from, to } = query.filters;
        const params = { from, to, ...(projectId && { projectId }), ...(teamId && { teamId }) };
        api.get("/analytics", {
            params,
            headers: { Authorization: "Bearer " + token },
            signal: controller.signal,
        })
            .then(({ data }) => {
                if (controller.signal.aborted) return;
                if (!data?.outcomes || !data.findings?.trend) {
                    setResult((previous) => ({
                        query,
                        options: previous?.options,
                        error: "The Analytics API returned an older response. Reload the updated backend and try again.",
                    }));
                    return;
                }
                setResult({ query, data, options: data.filters });
            })
            .catch((error) => {
                if (!controller.signal.aborted) {
                    setResult((previous) => ({
                        query,
                        options: previous?.options,
                        error:
                            error.response?.data?.message ||
                            "Unable to load analytics. Please try again.",
                    }));
                }
            });
        return () => controller.abort();
    }, [query, token]);

    const apply = (event) => {
        event.preventDefault();
        const error = analyticsDateError(draft);
        setFilterError(error);
        if (!error) setQuery({ filters: draft });
    };

    const reset = () => {
        const filters = defaultAnalyticsFilters();
        setDraft(filters);
        setFilterError("");
        setQuery({ filters });
    };

    return (
        <div className="space-y-5 sm:space-y-6">
            <header>
                <h1 className="text-2xl font-semibold sm:text-3xl">Analytics</h1>
                <p className="mt-2 text-sm text-muted-foreground">
                    Track code quality, review outcomes and AI findings across your workspace.
                </p>
            </header>
            <form onSubmit={apply} className={panelClass + " space-y-3 p-4"}>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <label className="min-w-0 space-y-1 text-sm font-medium">
                        <span>Date range</span>
                        <select
                            className={inputClass}
                            value={draft.period}
                            onChange={(event) => {
                                const period = event.target.value;
                                setFilterError("");
                                setDraft({
                                    ...draft,
                                    period,
                                    ...(period !== "custom" && presetDates(period)),
                                });
                            }}
                        >
                            {analyticsPeriods.map(({ value, label }) => (
                                <option key={value} value={value}>
                                    {label}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="min-w-0 space-y-1 text-sm font-medium">
                        <span>Team</span>
                        <select
                            className={inputClass}
                            value={draft.teamId}
                            disabled={!options}
                            onChange={(event) => {
                                const teamId = event.target.value;
                                const scopedProjects = projectsForTeam(options.projects, teamId);
                                setDraft({
                                    ...draft,
                                    teamId,
                                    projectId: scopedProjects.some(
                                        ({ _id }) => _id === draft.projectId
                                    )
                                        ? draft.projectId
                                        : "",
                                });
                            }}
                        >
                            <option value="">All my teams</option>
                            {options?.teams.map(({ _id, name }) => (
                                <option key={_id} value={_id}>
                                    {name}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="min-w-0 space-y-1 text-sm font-medium">
                        <span>Project</span>
                        <select
                            className={inputClass}
                            value={draft.projectId}
                            disabled={!options}
                            onChange={(event) =>
                                setDraft({ ...draft, projectId: event.target.value })
                            }
                        >
                            <option value="">All projects</option>
                            {projects.map(({ _id, name }) => (
                                <option key={_id} value={_id}>
                                    {name}
                                </option>
                            ))}
                        </select>
                    </label>
                    {draft.period === "custom" &&
                        ["from", "to"].map((field) => (
                            <label key={field} className="min-w-0 space-y-1 text-sm font-medium">
                                <span>{field === "from" ? "From" : "To"}</span>
                                <input
                                    className={inputClass}
                                    type="date"
                                    required
                                    value={draft[field]}
                                    onChange={(event) => {
                                        setDraft({ ...draft, [field]: event.target.value });
                                        setFilterError("");
                                    }}
                                />
                            </label>
                        ))}
                </div>
                {filterError && (
                    <p role="alert" className="text-sm text-danger">
                        {filterError}
                    </p>
                )}
                <div className="flex flex-wrap items-center gap-3">
                    <button className={buttonClass} type="submit">
                        Apply filters
                    </button>
                    <button
                        className="rounded-md border border-border px-4 py-2 text-sm hover:bg-accent"
                        type="button"
                        onClick={reset}
                    >
                        Reset
                    </button>
                    <p className="text-xs text-muted-foreground" aria-live="polite">
                        {fmtDate(query.filters.from)} – {fmtDate(query.filters.to)} · UTC
                    </p>
                </div>
            </form>
            {!current && (
                <p role="status" className={panelClass + " p-5 text-sm"}>
                    Loading analytics…
                </p>
            )}
            {current?.error && (
                <div role="alert" className={panelClass + " space-y-3 p-5"}>
                    <p>{current.error}</p>
                    <button
                        className={buttonClass}
                        type="button"
                        onClick={() => setQuery({ ...query })}
                    >
                        Retry
                    </button>
                </div>
            )}
            {current?.data && <Results data={current.data} />}
        </div>
    );
}

export default function Analytics() {
    const { token } = useAuth();
    return <AnalyticsWorkspace key={token} token={token} />;
}

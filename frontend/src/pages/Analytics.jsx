import { useEffect, useState } from "react";
import { BarChart3, CheckCircle2, Folder, GitPullRequest, Users } from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import api from "../services/api";
import {
    analyticsDateError,
    bucketActivity,
    defaultAnalyticsFilters,
    projectsForTeam,
} from "../utils/analytics";

const number = new Intl.NumberFormat();
const day = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
const dateLabel = (value) => day.format(new Date(value + "T00:00:00Z"));
const percentage = new Intl.NumberFormat(undefined, {
    style: "percent",
    maximumFractionDigits: 1,
});
const panelClass = "rounded-xl border border-border bg-card";
const inputClass = "h-10 w-full min-w-0 rounded-md border border-border bg-background px-3 text-sm";
const primaryButton = "rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground";

function Metric({ label, value, icon: Icon }) {
    return (
        <section className={panelClass + " p-4 sm:p-5"}>
            <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
                <h2>{label}</h2>
                <Icon className="size-4 shrink-0" aria-hidden="true" />
            </div>
            <p className="mt-3 text-2xl font-semibold tabular-nums sm:text-3xl">{value}</p>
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

function Breakdown({ rows, empty }) {
    const maximum = Math.max(0, ...rows.map(({ count }) => count));
    if (!maximum) return <p className="text-sm text-muted-foreground">{empty}</p>;
    return (
        <ul className="space-y-3">
            {rows.map(({ label, count, id }) => (
                <li key={id ?? label}>
                    <div className="mb-1 flex justify-between gap-3 text-sm">
                        <span className="min-w-0 break-words">{label}</span>
                        <span className="tabular-nums">{number.format(count)}</span>
                    </div>
                    <div aria-hidden="true" className="h-2 rounded-full bg-muted">
                        <div
                            className="h-full rounded-full bg-primary"
                            style={{ width: (count / maximum) * 100 + "%" }}
                        />
                    </div>
                </li>
            ))}
        </ul>
    );
}

function ReviewActivity({ activity, from, to }) {
    const buckets = bucketActivity(activity, from, to);
    const maximum = Math.max(0, ...buckets.map(({ count }) => count));
    if (!maximum) {
        return <p className="text-sm text-muted-foreground">No review activity in this period.</p>;
    }
    return (
        <>
            <ul className="flex h-40 items-end gap-1 border-b border-border px-1">
                {buckets.map((bucket) => {
                    const range =
                        dateLabel(bucket.from) +
                        (bucket.from === bucket.to ? "" : " – " + dateLabel(bucket.to));
                    const label = range + ": " + number.format(bucket.count);
                    return (
                        <li
                            key={bucket.from}
                            className="flex h-full min-w-0 flex-1 items-end"
                            title={label}
                        >
                            <span className="sr-only">{label}</span>
                            <div
                                aria-hidden="true"
                                className="w-full rounded-t bg-primary"
                                style={{ height: (bucket.count / maximum) * 100 + "%" }}
                            />
                        </li>
                    );
                })}
            </ul>
            <div className="mt-2 flex justify-between gap-2 text-xs text-muted-foreground">
                <span>{dateLabel(from)}</span>
                <span>{dateLabel(to)}</span>
            </div>
        </>
    );
}

function AnalyticsResults({ data }) {
    const { totals, approvalRate, statuses, activity, findings, contributors, filters } = data;
    return (
        <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 sm:gap-4">
                <Metric label="Projects" value={number.format(totals.projects)} icon={Folder} />
                <Metric label="Teams" value={number.format(totals.teams)} icon={Users} />
                <Metric
                    label="Code reviews"
                    value={number.format(totals.reviews)}
                    icon={GitPullRequest}
                />
                <Metric
                    label="Approval rate"
                    value={approvalRate === null ? "—" : percentage.format(approvalRate / 100)}
                    icon={CheckCircle2}
                />
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
                <Panel
                    title="Review activity"
                    description="Review creation, status changes, comments and AI reviews recorded in the selected period."
                >
                    <ReviewActivity activity={activity} from={filters.from} to={filters.to} />
                </Panel>
                <Panel
                    title="Review status"
                    description="Current status of reviews created in this period. Approval rate is the approved share of those reviews."
                >
                    <Breakdown rows={statuses} empty="No reviews created in this period." />
                </Panel>
                <Panel
                    title="AI findings by category"
                    description="Issues recorded in saved AI review runs during this period."
                >
                    <Breakdown rows={findings.categories} empty="No AI findings in this period." />
                </Panel>
                <Panel title="AI findings by severity">
                    <Breakdown rows={findings.severities} empty="No AI findings in this period." />
                </Panel>
                <Panel
                    title="Contributor activity"
                    description="Up to 10 contributors ranked by recorded review events."
                >
                    <Breakdown
                        rows={contributors.map((person) => ({ ...person, label: person.name }))}
                        empty="No contributor activity in this period."
                    />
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
    const hasFilters = Boolean(draft.projectId || draft.teamId);
    const dateHint = "Dates use UTC and apply to reviews, activity and AI findings.";

    useEffect(() => {
        if (!token) return;
        const controller = new AbortController();
        const params = Object.fromEntries(
            Object.entries(query.filters).filter(([, value]) => value)
        );
        api.get("/analytics", {
            params,
            headers: { Authorization: "Bearer " + token },
            signal: controller.signal,
        })
            .then(({ data }) => {
                if (!controller.signal.aborted) setResult({ query, data, options: data.filters });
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
                <div className="flex items-center gap-2">
                    <BarChart3 className="size-6 text-primary" aria-hidden="true" />
                    <h1 className="text-2xl font-semibold sm:text-3xl">Analytics</h1>
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                    Track review activity and AI findings for the teams and projects you can access.
                </p>
            </header>
            <form onSubmit={apply} className={panelClass + " space-y-3 p-4 sm:p-5"}>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    <label className="min-w-0 space-y-1 text-sm font-medium">
                        <span>Team</span>
                        <select
                            className={inputClass}
                            value={draft.teamId}
                            disabled={!options}
                            onChange={(event) => {
                                const teamId = event.target.value;
                                const projects = projectsForTeam(options.projects, teamId);
                                setDraft({
                                    ...draft,
                                    teamId,
                                    projectId: projects.some(({ _id }) => _id === draft.projectId)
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
                    <label className="min-w-0 space-y-1 text-sm font-medium">
                        <span>From</span>
                        <input
                            className={inputClass}
                            type="date"
                            aria-describedby="analytics-date-hint"
                            required
                            value={draft.from}
                            onChange={(event) => {
                                setDraft({ ...draft, from: event.target.value });
                                setFilterError("");
                            }}
                        />
                    </label>
                    <label className="min-w-0 space-y-1 text-sm font-medium">
                        <span>To</span>
                        <input
                            className={inputClass}
                            type="date"
                            aria-describedby="analytics-date-hint"
                            required
                            value={draft.to}
                            onChange={(event) => {
                                setDraft({ ...draft, to: event.target.value });
                                setFilterError("");
                            }}
                        />
                    </label>
                </div>
                {filterError && (
                    <p role="alert" className="text-sm text-danger">
                        {filterError}
                    </p>
                )}
                <div className="flex flex-wrap items-center gap-3">
                    <button className={primaryButton} type="submit">
                        Apply filters
                    </button>
                    <button
                        className="rounded-md border border-border px-4 py-2 text-sm"
                        type="button"
                        onClick={reset}
                    >
                        Reset
                    </button>
                    <p id="analytics-date-hint" className="text-sm text-muted-foreground">
                        {dateHint}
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
                        className={primaryButton}
                        type="button"
                        onClick={() => setQuery({ ...query })}
                    >
                        Retry
                    </button>
                </div>
            )}
            {current?.data && (
                <>
                    {!options.projects.length && !hasFilters && (
                        <p className={panelClass + " p-5 text-sm text-muted-foreground"}>
                            No accessible projects yet.
                        </p>
                    )}
                    <AnalyticsResults data={current.data} />
                </>
            )}
        </div>
    );
}

export default function Analytics() {
    const { token } = useAuth();
    return <AnalyticsWorkspace key={token} token={token} />;
}

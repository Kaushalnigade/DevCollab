import { chartBuckets, chartX, seriesPath } from "../utils/analytics";

const formatDay = new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
});
const formatFullDay = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" });
const number = new Intl.NumberFormat();
const percent = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 1 });
const formatUtc = (formatter, date) => formatter.format(new Date(date + "T00:00:00Z"));
const rangeLabel = ({ from, to }) =>
    from === to
        ? formatUtc(formatFullDay, from)
        : formatUtc(formatFullDay, from) + " – " + formatUtc(formatFullDay, to);

const severityColors = {
    Critical: "var(--danger)",
    High: "var(--warning)",
    Medium: "var(--info)",
    Low: "var(--muted-foreground)",
    Info: "var(--primary)",
    Other: "var(--chart-5)",
};
const qualityColor = "var(--primary)";
const issuesColor = "var(--warning)";
const approvedColor = "var(--success)";
const changesColor = "var(--warning)";

function EmptyChart({ children }) {
    return (
        <p className="grid min-h-36 place-items-center rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
            {children}
        </p>
    );
}

function Legend({ items }) {
    return (
        <ul className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {items.map(({ label, color }) => (
                <li key={label} className="inline-flex items-center gap-1.5">
                    <span
                        aria-hidden="true"
                        className="size-2.5 rounded-full"
                        style={{ backgroundColor: color }}
                    />
                    {label}
                </li>
            ))}
        </ul>
    );
}

function DateLabels({ buckets }) {
    const last = buckets.length - 1;
    const indexes = [...new Set([0, Math.round(last / 3), Math.round((last * 2) / 3), last])];
    return (
        <div
            aria-hidden="true"
            className="mt-2 flex justify-between gap-1 text-xs text-muted-foreground"
        >
            {indexes.map((index) => (
                <span key={index}>{formatUtc(formatDay, buckets[index].from)}</span>
            ))}
        </div>
    );
}

function Axis({ label, values, right = false }) {
    return (
        <div
            aria-label={label}
            className={
                "flex h-44 flex-col justify-between text-xs tabular-nums text-muted-foreground sm:h-52 " +
                (right ? "text-left" : "text-right")
            }
        >
            {values.map((value) => (
                <span key={value}>{number.format(value)}</span>
            ))}
        </div>
    );
}

function ChartGrid() {
    return (
        <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex flex-col justify-between"
        >
            {[0, 1, 2, 3, 4].map((line) => (
                <div key={line} className="border-t border-dashed border-border" />
            ))}
        </div>
    );
}

export function QualityChart({ findings, from, to }) {
    if (!findings.trend.length)
        return <EmptyChart>No saved AI analyses in this period.</EmptyChart>;

    const buckets = chartBuckets(findings.trend, from, to, findings.unit);
    const scores = buckets.map(({ values }) => values?.score ?? null);
    const issues = buckets.map(({ values }) => values?.findings ?? null);
    const step = Math.max(1, Math.ceil(Math.max(...issues) / 4));
    const maxIssues = step * 4;

    return (
        <figure aria-label="Code quality heuristic and AI findings over time">
            <Legend
                items={[
                    { label: "Quality score (left)", color: qualityColor },
                    { label: "AI findings (right)", color: issuesColor },
                ]}
            />
            <div className="grid grid-cols-[2rem_minmax(0,1fr)_2rem] gap-2">
                <Axis label="Quality score" values={[100, 75, 50, 25, 0]} />
                <div className="min-w-0">
                    <div className="relative h-44 sm:h-52">
                        <ChartGrid />
                        <svg
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
                            viewBox="0 0 100 100"
                            preserveAspectRatio="none"
                        >
                            <path
                                d={seriesPath(scores, 100)}
                                fill="none"
                                stroke={qualityColor}
                                strokeWidth="2.25"
                                vectorEffect="non-scaling-stroke"
                            />
                            <path
                                d={seriesPath(issues, maxIssues)}
                                fill="none"
                                stroke={issuesColor}
                                strokeWidth="2.25"
                                vectorEffect="non-scaling-stroke"
                            />
                        </svg>
                        {buckets.map((bucket, index) => {
                            if (!bucket.values) return null;
                            const left = chartX(index, buckets.length);
                            const score = scores[index];
                            const count = issues[index];
                            const top = Math.max(0, Math.min(100, 100 - (count / maxIssues) * 100));
                            const pointText =
                                rangeLabel(bucket) +
                                " · " +
                                number.format(count) +
                                " findings · " +
                                (score === null
                                    ? "Quality score unavailable"
                                    : "Quality score " + score);
                            return (
                                <div key={bucket.date}>
                                    {score !== null && (
                                        <span
                                            aria-hidden="true"
                                            className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-card"
                                            style={{
                                                left: left + "%",
                                                top: 100 - score + "%",
                                                backgroundColor: qualityColor,
                                            }}
                                        />
                                    )}
                                    <span
                                        aria-hidden="true"
                                        className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-card"
                                        style={{
                                            left: left + "%",
                                            top: top + "%",
                                            backgroundColor: issuesColor,
                                        }}
                                    />
                                    <span
                                        tabIndex={0}
                                        aria-label={pointText}
                                        className="group absolute inset-y-0 z-10 w-4 hover:z-20 focus-visible:z-20 -translate-x-1/2 rounded outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        style={{ left: left + "%" }}
                                    >
                                        <span
                                            aria-hidden="true"
                                            className={
                                                "pointer-events-none absolute top-0 z-20 hidden w-36 rounded-md border border-border bg-popover p-2 text-xs text-popover-foreground shadow-md group-hover:block group-focus-visible:block " +
                                                (left > 50 ? "right-2" : "left-2")
                                            }
                                        >
                                            {pointText}
                                        </span>
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                    <DateLabels buckets={buckets} />
                </div>
                <Axis label="AI findings" right values={[4 * step, 3 * step, 2 * step, step, 0]} />
            </div>
            {findings.scoredSamples === 0 && (
                <figcaption className="mt-3 text-xs text-muted-foreground">
                    Saved runs in this range have no analyzed line count. The quality line is
                    unavailable.
                </figcaption>
            )}
        </figure>
    );
}

export function CompletedReviewsChart({ outcomes, from, to }) {
    if (!outcomes.completed)
        return <EmptyChart>No recorded review completions in this period.</EmptyChart>;

    const buckets = chartBuckets(outcomes.weeks, from, to, "week");
    const maximum = Math.max(
        ...buckets.map(({ values }) => (values?.approved ?? 0) + (values?.changesRequested ?? 0))
    );
    const step = Math.max(1, Math.ceil(maximum / 4));
    const scale = step * 4;

    return (
        <figure aria-label="Weekly approved and changes requested review outcomes">
            <Legend
                items={[
                    { label: "Approved", color: approvedColor },
                    { label: "Changes requested", color: changesColor },
                ]}
            />
            <div className="grid grid-cols-[2rem_minmax(0,1fr)] gap-2">
                <Axis label="Completed reviews" values={[scale, 3 * step, 2 * step, step, 0]} />
                <div className="min-w-0">
                    <div className="relative">
                        <ChartGrid />
                        <ul className="relative flex h-44 items-end justify-around gap-px px-1 sm:h-52">
                            {buckets.map((bucket) => {
                                const approved = bucket.values?.approved ?? 0;
                                const changes = bucket.values?.changesRequested ?? 0;
                                const label =
                                    rangeLabel(bucket) +
                                    " · " +
                                    approved +
                                    " approved · " +
                                    changes +
                                    " changes requested";
                                return (
                                    <li
                                        key={bucket.date}
                                        tabIndex={0}
                                        aria-label={label}
                                        title={label}
                                        className="group relative flex h-full w-full max-w-10 flex-col justify-end rounded-t outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    >
                                        <span
                                            aria-hidden="true"
                                            className="rounded-t-sm"
                                            style={{
                                                height: (changes * 100) / scale + "%",
                                                backgroundColor: changesColor,
                                            }}
                                        />
                                        <span
                                            aria-hidden="true"
                                            style={{
                                                height: (approved * 100) / scale + "%",
                                                backgroundColor: approvedColor,
                                            }}
                                        />
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                    <DateLabels buckets={buckets} />
                </div>
            </div>
        </figure>
    );
}

export function CountBars({ rows, total, showShare = true, colors = {} }) {
    return (
        <ul className="space-y-3">
            {rows.map(({ id, label, count }) => {
                const share = total ? count / total : 0;
                return (
                    <li key={id ?? label}>
                        <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                            <span className="min-w-0 break-words">{label}</span>
                            <span className="shrink-0 text-right tabular-nums">
                                {number.format(count)}
                                {showShare && (
                                    <span className="ml-2 text-xs text-muted-foreground">
                                        {percent.format(share)}
                                    </span>
                                )}
                            </span>
                        </div>
                        <div aria-hidden="true" className="h-1.5 rounded-full bg-muted">
                            <div
                                className="h-full rounded-full"
                                style={{
                                    width: share * 100 + "%",
                                    backgroundColor: colors[label] || qualityColor,
                                }}
                            />
                        </div>
                    </li>
                );
            })}
        </ul>
    );
}

export function SeverityChart({ rows, total }) {
    if (!total) return <EmptyChart>No AI findings for this selection.</EmptyChart>;

    const visible = rows.filter(
        ({ label, count }) => count || ["Critical", "High", "Medium", "Low"].includes(label)
    );
    const colored = visible.filter(({ count }) => count > 0);
    const { slices } = colored.reduce(
        ({ before, slices }, { label, count }) => {
            const after = before + count;
            const segment =
                severityColors[label] +
                " " +
                (before * 100) / total +
                "% " +
                (after * 100) / total +
                "%";
            return { before: after, slices: [...slices, segment] };
        },
        { before: 0, slices: [] }
    );
    const gradient =
        colored.length === 1
            ? severityColors[colored[0].label]
            : "conic-gradient(" + slices.join(", ") + ")";
    return (
        <div className="grid items-center gap-5 min-[460px]:grid-cols-[9rem_minmax(0,1fr)] xl:gap-6">
            <div
                aria-hidden="true"
                className="relative mx-auto grid size-32 place-items-center rounded-full sm:size-36"
                style={{ background: gradient }}
            >
                <div className="grid size-[74%] place-content-center rounded-full bg-card text-center">
                    <span className="text-2xl font-semibold tabular-nums">
                        {number.format(total)}
                    </span>
                    <span className="text-xs text-muted-foreground">Findings</span>
                </div>
            </div>
            <CountBars rows={visible} total={total} colors={severityColors} />
        </div>
    );
}

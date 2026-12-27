const DAY = 86_400_000;
const dateKey = (time) => new Date(time).toISOString().slice(0, 10);

export const analyticsPeriods = [
    { value: "7", label: "Last 7 days" },
    { value: "28", label: "Last 4 weeks" },
    { value: "56", label: "Last 8 weeks" },
    { value: "84", label: "Last 12 weeks" },
    { value: "custom", label: "Custom date range" },
];

export function presetDates(period, now = Date.now()) {
    return { from: dateKey(now - (Number(period) - 1) * DAY), to: dateKey(now) };
}

export function defaultAnalyticsFilters(now = Date.now()) {
    return { projectId: "", teamId: "", period: "28", ...presetDates("28", now) };
}

export function projectsForTeam(projects, teamId) {
    return teamId ? projects.filter((project) => project.teamIds.includes(teamId)) : projects;
}

export function analyticsDateError({ from, to }) {
    if (!from || !to || from > to) return "Choose a start date on or before the end date.";
    const width = Date.parse(to) - Date.parse(from);
    return width >= 366 * DAY ? "Choose a date range of up to 366 days." : "";
}

export function chartBuckets(rows, from, to, unit) {
    const start = Date.parse(from);
    const end = Date.parse(to);
    const duration = unit === "week" ? 7 : 1;
    const weekday = new Date(start).getUTCDay();
    const first = duration === 7 ? start - ((weekday + 6) % 7) * DAY : start;
    const byDate = new Map(rows.map((row) => [row.date, row]));
    const result = [];
    for (let time = first; time <= end; time += duration * DAY) {
        const date = dateKey(time);
        result.push({
            date,
            from: dateKey(Math.max(start, time)),
            to: dateKey(Math.min(end, time + (duration - 1) * DAY)),
            values: byDate.get(date) ?? null,
        });
    }
    return result;
}

export function chartX(index, length) {
    return length === 1 ? 50 : 2 + (index * 96) / (length - 1);
}

export function seriesPath(values, maximum) {
    let contiguous = false;
    return values
        .map((value, index) => {
            if (value === null) {
                contiguous = false;
                return "";
            }
            const point =
                (contiguous ? "L" : "M") +
                chartX(index, values.length) +
                "," +
                (100 - (value * 100) / maximum);
            contiguous = true;
            return point;
        })
        .filter(Boolean)
        .join(" ");
}

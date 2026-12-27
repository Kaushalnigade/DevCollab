const DAY = 86_400_000;
const dateKey = (time) => new Date(time).toISOString().slice(0, 10);

export function defaultAnalyticsFilters(now = Date.now()) {
    return { projectId: "", teamId: "", from: dateKey(now - 29 * DAY), to: dateKey(now) };
}

export function projectsForTeam(projects, teamId) {
    return teamId ? projects.filter((project) => project.teamIds.includes(teamId)) : projects;
}

export function analyticsDateError({ from, to }) {
    if (!from || !to || from > to) return "Choose a start date on or before the end date.";
    const width = Date.parse(to) - Date.parse(from);
    return width >= 366 * DAY ? "Choose a date range of up to 366 days." : "";
}

export function bucketActivity(activity, from, to) {
    const start = Date.parse(from);
    const end = Date.parse(to);
    const days = (end - start) / DAY + 1;
    const width = Math.ceil(days / 30);
    const dateCounts = new Map(activity.map(({ date, count }) => [date, count]));
    const buckets = [];
    for (let time = start; time <= end; time += width * DAY) {
        const last = Math.min(end, time + (width - 1) * DAY);
        let count = 0;
        for (let day = time; day <= last; day += DAY) {
            count += dateCounts.get(dateKey(day)) || 0;
        }
        buckets.push({ from: dateKey(time), to: dateKey(last), count });
    }
    return buckets;
}

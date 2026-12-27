import api, { WORKSPACE_READ_TIMEOUT } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
    ArrowUpRight,
    Check,
    Code2,
    FolderKanban,
    LoaderCircle,
    Plus,
    Search,
    Users,
    UsersRound,
    X,
} from "lucide-react";

const EMPTY_TEAMS = [];
const AVATAR_COLORS = [
    "bg-primary-soft text-primary",
    "bg-secondary text-secondary-foreground",
    "bg-warning-soft text-warning",
    "bg-info-soft text-info",
];

function getInitials(member) {
    if (!member) return "?";

    const name =
        typeof member === "string"
            ? member
            : member.name || member.fullName || member.username || member.email || "";

    if (!name) return "?";

    const parts = name.trim().split(/\s+/);

    if (parts.length === 1) {
        return parts[0].slice(0, 2).toUpperCase();
    }

    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getMemberName(member) {
    if (typeof member === "string") return member;

    return member?.name || member?.fullName || member?.username || member?.email || "";
}

function getTeamMembers(team) {
    if (Array.isArray(team.members)) {
        return team.members;
    }

    return [];
}

function getTeamRole(team) {
    const role = team.currentUserRole || team.role;

    if (!role || typeof role !== "string") return null;

    const normalizedRole = role.toLowerCase();

    if (normalizedRole === "owner") return "Owner";
    if (normalizedRole === "admin") return "Admin";
    if (normalizedRole === "member") return "Member";

    return null;
}

function getTeamLead(team) {
    const owner = team.owner || team.createdBy || team.leader;

    if (typeof owner === "object" && owner !== null) {
        return getMemberName(owner);
    }

    return "";
}

function TeamCard({ team }) {
    const members = getTeamMembers(team);
    const visibleMembers = members.slice(0, 4);
    const remainingMembers = Math.max(0, members.length - 4);

    const role = getTeamRole(team);
    const lead = getTeamLead(team);

    const projects = Array.isArray(team.projects) ? team.projects.length : null;

    return (
        <Link
            to={`/teams/${team._id}`}
            className="group flex min-w-0 flex-col rounded-2xl border border-border bg-card p-5 transition-all duration-200 ease-out hover:-translate-y-1 hover:border-primary/35 hover:shadow-lg hover:shadow-foreground/5 sm:p-6"
        >
            {/* Team heading */}
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <h3 className="truncate text-lg font-bold tracking-tight text-foreground transition-colors group-hover:text-primary">
                        {team.name}
                    </h3>

                    <p className="mt-1 truncate text-sm text-muted-foreground">
                        {lead ? `Lead · ${lead}` : "Team workspace"}
                    </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                    {role && (
                        <span
                            className={`rounded-full px-3 py-1 text-xs font-semibold ${
                                role === "Owner"
                                    ? "bg-primary-soft text-primary"
                                    : role === "Admin"
                                      ? "bg-secondary text-secondary-foreground"
                                      : "bg-muted text-muted-foreground"
                            }`}
                        >
                            {role}
                        </span>
                    )}

                    <span className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors group-hover:bg-primary-soft group-hover:text-primary">
                        <ArrowUpRight size={17} aria-hidden="true" />
                    </span>
                </div>
            </div>

            {/* Team member avatars */}
            <div className="mt-6 flex min-h-9 items-center">
                {visibleMembers.length > 0 ? (
                    <>
                        <div className="flex items-center pl-0.5">
                            {visibleMembers.map((member, index) => (
                                <div
                                    key={
                                        member?._id ||
                                        member?.id ||
                                        member?.userId ||
                                        `${getMemberName(member)}-${index}`
                                    }
                                    title={getMemberName(member) || "Team member"}
                                    className={`relative flex h-9 w-9 items-center justify-center rounded-full border-2 border-card text-[11px] font-bold ring-1 ring-foreground/5 ${
                                        AVATAR_COLORS[index % AVATAR_COLORS.length]
                                    } ${index > 0 ? "-ml-2" : ""}`}
                                    style={{ zIndex: visibleMembers.length - index }}
                                >
                                    {getInitials(member)}
                                </div>
                            ))}
                        </div>

                        {remainingMembers > 0 && (
                            <span className="ml-3 text-xs font-medium text-muted-foreground">
                                +{remainingMembers} more
                            </span>
                        )}
                    </>
                ) : (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <UsersRound size={17} className="text-primary" aria-hidden="true" />
                        <span>Team members</span>
                    </div>
                )}
            </div>

            {/* Divider */}
            <div className="my-5 border-t border-border" />

            {/* Team statistics */}
            <div className="mt-auto grid grid-cols-2 gap-4">
                <div>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Users size={14} aria-hidden="true" />
                        Members
                    </div>

                    <p className="mt-1 text-lg font-bold text-foreground">
                        {Array.isArray(team.members) ? team.members.length : "—"}
                    </p>
                </div>

                <div>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <FolderKanban size={14} aria-hidden="true" />
                        Projects
                    </div>

                    <p className="mt-1 text-lg font-bold text-foreground">
                        {projects === null ? "—" : projects}
                    </p>
                </div>
            </div>
        </Link>
    );
}

function Teams() {
    const { token } = useAuth();
    const [reload, setReload] = useState(0);
    const [teamResult, setTeamResult] = useState(null);
    const current =
        teamResult?.token === token && teamResult?.reload === reload ? teamResult : null;
    const teams = current?.items ?? EMPTY_TEAMS;
    const loading = Boolean(token) && !current;
    const loadError = current?.error;
    const refreshTeams = () => setReload((value) => value + 1);
    const [teamName, setTeamName] = useState("");
    const [searchTerm, setSearchTerm] = useState("");
    const [error, setError] = useState("");
    const [creating, setCreating] = useState(false);
    const [message, setMessage] = useState("");

    useEffect(() => {
        if (!token) return;
        const controller = new AbortController();
        api.get("/teams", { signal: controller.signal, timeout: WORKSPACE_READ_TIMEOUT })
            .then(({ data }) => {
                if (!controller.signal.aborted) {
                    setTeamResult({
                        token,
                        reload,
                        items: Array.isArray(data) ? data : data?.teams || [],
                    });
                }
            })
            .catch((requestError) => {
                if (!controller.signal.aborted) {
                    setTeamResult({
                        token,
                        reload,
                        error: requestError.response?.data?.message || "Failed to load teams.",
                    });
                }
            });
        return () => controller.abort();
    }, [reload, token]);

    const handleCreateTeam = async (event) => {
        event.preventDefault();

        if (!teamName.trim()) {
            setError("Please enter a team name.");
            setMessage("");
            return;
        }

        try {
            setCreating(true);
            setError("");
            setMessage("");

            await api.post("/teams", {
                name: teamName.trim(),
            });

            setTeamName("");
            setMessage("Team created successfully!");

            refreshTeams();
        } catch (error) {
            console.error("Failed to create team:", error);

            setError(error.response?.data?.message || "Failed to create team.");
        } finally {
            setCreating(false);
        }
    };

    const filteredTeams = useMemo(() => {
        const query = searchTerm.trim().toLowerCase();

        if (!query) return teams;

        return teams.filter((team) => (team.name || "").toLowerCase().includes(query));
    }, [teams, searchTerm]);

    return (
        <div className="min-h-full bg-background px-4 py-6 sm:px-6 lg:px-8">
            {/* Page heading */}
            <section className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
                <div>
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-primary">
                        <UsersRound size={15} aria-hidden="true" />
                        Workspace
                    </div>

                    <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground">
                        Teams
                    </h1>

                    <p className="mt-2 text-sm text-muted-foreground sm:text-base">
                        Manage your teams, members, and collaboration workspaces.
                    </p>
                </div>

                <div className="flex h-11 shrink-0 items-center gap-2 self-start rounded-xl border border-border bg-card px-4 text-sm text-muted-foreground">
                    <Users size={17} className="text-primary" aria-hidden="true" />

                    <span>
                        {loading || loadError ? "—" : teams.length}{" "}
                        {teams.length === 1 ? "team" : "teams"}
                    </span>
                </div>
            </section>

            {/* Create team */}
            <section className="mt-7 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
                <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                        <Plus size={21} aria-hidden="true" />
                    </div>

                    <div>
                        <h2 className="font-bold text-foreground">Create a team</h2>

                        <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
                            Create a workspace for your next collaboration.
                        </p>
                    </div>
                </div>

                <form onSubmit={handleCreateTeam} className="mt-4 flex flex-col gap-3 sm:flex-row">
                    <div className="relative min-w-0 flex-1">
                        <Code2
                            size={18}
                            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                            aria-hidden="true"
                        />

                        <input
                            type="text"
                            placeholder="Enter your team name"
                            value={teamName}
                            onChange={(event) => setTeamName(event.target.value)}
                            maxLength={100}
                            aria-label="Team name"
                            className="h-11 w-full rounded-xl field-surface pl-11 pr-4 text-sm outline-none transition focus:ring-2 focus:ring-ring"
                        />
                    </div>

                    <button
                        type="submit"
                        disabled={creating || !teamName.trim()}
                        className="inline-flex h-11 items-center justify-center gap-2 rounded-xl action-primary px-5 text-sm font-bold shadow-md transition-all duration-200 enabled:hover:shadow-lg disabled:cursor-not-allowed"
                    >
                        {creating ? (
                            <>
                                <LoaderCircle size={17} className="animate-spin" />
                                Creating...
                            </>
                        ) : (
                            <>
                                <Plus size={17} />
                                Create Team
                            </>
                        )}
                    </button>
                </form>

                {message && (
                    <div
                        role="status"
                        className="mt-4 flex items-center gap-2 rounded-xl bg-success-soft px-3 py-2.5 text-sm font-medium text-success"
                    >
                        <Check size={17} aria-hidden="true" />
                        {message}
                    </div>
                )}

                {error && (
                    <div
                        role="alert"
                        className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-danger-soft px-3 py-2.5 text-sm text-danger"
                    >
                        <span>{error}</span>

                        <button
                            type="button"
                            onClick={() => setError("")}
                            className="shrink-0 rounded-lg p-1 transition hover:bg-danger/10"
                            aria-label="Dismiss error"
                        >
                            <X size={16} />
                        </button>
                    </div>
                )}
            </section>

            {/* Team list heading and search */}
            <section className="mt-9">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                    <div>
                        <h2 className="text-xl font-bold text-foreground">Your teams</h2>

                        <p className="mt-1 text-sm text-muted-foreground">
                            Your collaboration workspaces in one place.
                        </p>
                    </div>

                    <div className="relative w-full sm:max-w-xs">
                        <Search
                            size={18}
                            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                            aria-hidden="true"
                        />

                        <input
                            type="search"
                            value={searchTerm}
                            onChange={(event) => setSearchTerm(event.target.value)}
                            placeholder="Search teams..."
                            aria-label="Search teams"
                            className="h-11 w-full rounded-xl field-surface pl-10 pr-4 text-sm outline-none transition focus:ring-2 focus:ring-ring"
                        />
                    </div>
                </div>

                {/* Loading state */}
                {loading ? (
                    <div
                        role="status"
                        className="mt-6 flex min-h-48 flex-col items-center justify-center rounded-2xl border border-border bg-card"
                    >
                        <LoaderCircle
                            size={28}
                            className="animate-spin text-primary"
                            aria-hidden="true"
                        />

                        <p className="mt-3 text-sm text-muted-foreground">Loading your teams...</p>
                    </div>
                ) : loadError ? (
                    <div
                        role="alert"
                        className="mt-6 rounded-2xl border border-danger/30 bg-danger-soft p-6 text-center text-danger"
                    >
                        <p className="font-semibold text-danger">Unable to load your teams</p>

                        <p className="mt-2 text-sm text-danger">
                            {loadError} Check your connection and try again.
                        </p>

                        <button
                            type="button"
                            onClick={refreshTeams}
                            className="mt-4 rounded-xl action-primary px-4 py-2 text-sm font-semibold transition"
                        >
                            Try again
                        </button>
                    </div>
                ) : filteredTeams.length === 0 ? (
                    <div className="mt-6 flex min-h-56 flex-col items-center justify-center rounded-2xl border border-dashed border-input bg-card px-5 text-center">
                        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-soft text-primary">
                            {searchTerm ? (
                                <Search size={25} aria-hidden="true" />
                            ) : (
                                <UsersRound size={25} aria-hidden="true" />
                            )}
                        </div>

                        <h3 className="mt-4 font-bold text-foreground">
                            {searchTerm ? "No matching teams" : "No teams yet"}
                        </h3>

                        <p className="mt-2 max-w-sm text-sm text-muted-foreground">
                            {searchTerm
                                ? "Try another search term."
                                : "Create your first team to start collaborating with your teammates."}
                        </p>

                        {searchTerm && (
                            <button
                                type="button"
                                onClick={() => setSearchTerm("")}
                                className="mt-4 text-sm font-semibold text-primary hover:underline"
                            >
                                Clear search
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                        {filteredTeams.map((team) => (
                            <TeamCard key={team._id} team={team} />
                        ))}
                    </div>
                )}
            </section>
        </div>
    );
}

export default Teams;

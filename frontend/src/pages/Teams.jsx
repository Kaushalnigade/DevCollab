import api from "../services/api";
import { useCallback, useEffect, useMemo, useState } from "react";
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

const AVATAR_COLORS = [
    "bg-[#DDF3EF] text-[#006963]",
    "bg-[#E8E8FA] text-[#5145A5]",
    "bg-[#FCE8D9] text-[#9A4D17]",
    "bg-[#E2EDF9] text-[#285B91]",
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
            className="group flex min-w-0 flex-col rounded-2xl border border-[#E5D9CB] bg-white p-5 transition-all duration-200 ease-out hover:-translate-y-1 hover:border-[#99D3CD] hover:shadow-lg hover:shadow-[#007F79]/5 sm:p-6"
        >
            {/* Team heading */}
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <h3 className="truncate text-lg font-bold tracking-tight text-[#29231F] transition-colors group-hover:text-[#007F79]">
                        {team.name}
                    </h3>

                    <p className="mt-1 truncate text-sm text-[#756B62]">
                        {lead ? `Lead · ${lead}` : "Team workspace"}
                    </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                    {role && (
                        <span
                            className={`rounded-full px-3 py-1 text-xs font-semibold ${
                                role === "Owner"
                                    ? "bg-[#DDF3EF] text-[#006963]"
                                    : role === "Admin"
                                      ? "bg-[#EEEEF1] text-[#4B5563]"
                                      : "bg-[#F3F4F6] text-[#4B5563]"
                            }`}
                        >
                            {role}
                        </span>
                    )}

                    <span className="flex h-8 w-8 items-center justify-center rounded-lg text-[#756B62] transition-colors group-hover:bg-[#E6F4F2] group-hover:text-[#007F79]">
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
                                    className={`relative flex h-9 w-9 items-center justify-center rounded-full border-2 border-white text-[11px] font-bold ring-1 ring-black/5 ${
                                        AVATAR_COLORS[index % AVATAR_COLORS.length]
                                    } ${index > 0 ? "-ml-2" : ""}`}
                                    style={{ zIndex: visibleMembers.length - index }}
                                >
                                    {getInitials(member)}
                                </div>
                            ))}
                        </div>

                        {remainingMembers > 0 && (
                            <span className="ml-3 text-xs font-medium text-[#756B62]">
                                +{remainingMembers} more
                            </span>
                        )}
                    </>
                ) : (
                    <div className="flex items-center gap-2 text-sm text-[#756B62]">
                        <UsersRound size={17} className="text-[#008F86]" aria-hidden="true" />
                        <span>Team members</span>
                    </div>
                )}
            </div>

            {/* Divider */}
            <div className="my-5 border-t border-[#E5D9CB]" />

            {/* Team statistics */}
            <div className="mt-auto grid grid-cols-2 gap-4">
                <div>
                    <div className="flex items-center gap-2 text-xs text-[#756B62]">
                        <Users size={14} aria-hidden="true" />
                        Members
                    </div>

                    <p className="mt-1 text-lg font-bold text-[#29231F]">
                        {Array.isArray(team.members) ? team.members.length : "—"}
                    </p>
                </div>

                <div>
                    <div className="flex items-center gap-2 text-xs text-[#756B62]">
                        <FolderKanban size={14} aria-hidden="true" />
                        Projects
                    </div>

                    <p className="mt-1 text-lg font-bold text-[#29231F]">
                        {projects === null ? "—" : projects}
                    </p>
                </div>
            </div>
        </Link>
    );
}

function Teams() {
    const [teams, setTeams] = useState([]);
    const [teamName, setTeamName] = useState("");
    const [searchTerm, setSearchTerm] = useState("");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [creating, setCreating] = useState(false);
    const [message, setMessage] = useState("");

    const fetchTeams = useCallback(async () => {
        try {
            setError("");

            const response = await api.get("/teams");

            const data = response.data;

            setTeams(Array.isArray(data) ? data : data.teams || []);
        } catch (error) {
            console.error("Failed to fetch teams:", error);

            setError(error.response?.data?.message || "Failed to fetch teams.");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        const timer = setTimeout(() => {
            fetchTeams();
        }, 0);

        return () => clearTimeout(timer);
    }, [fetchTeams]);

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

            await fetchTeams();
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
        <div className="min-h-full bg-[var(--color-page)] px-4 py-6 sm:px-6 lg:px-8">
            {/* Page heading */}
            <section className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
                <div>
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-[#007F79]">
                        <UsersRound size={15} aria-hidden="true" />
                        Workspace
                    </div>

                    <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#29231F]">Teams</h1>

                    <p className="mt-2 text-sm text-[#756B62] sm:text-base">
                        Manage your teams, members, and collaboration workspaces.
                    </p>
                </div>

                <div className="flex h-11 shrink-0 items-center gap-2 self-start rounded-xl border border-[#E5D9CB] bg-white px-4 text-sm text-[#756B62]">
                    <Users size={17} className="text-[#007F79]" aria-hidden="true" />

                    <span>
                        {teams.length} {teams.length === 1 ? "team" : "teams"}
                    </span>
                </div>
            </section>

            {/* Create team */}
            <section className="mt-7 rounded-2xl border border-[#E5D9CB] bg-white p-4 shadow-sm sm:p-5">
                <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E6F4F2] text-[#007F79]">
                        <Plus size={21} aria-hidden="true" />
                    </div>

                    <div>
                        <h2 className="font-bold text-[#29231F]">Create a team</h2>

                        <p className="mt-0.5 text-xs text-[#756B62] sm:text-sm">
                            Create a workspace for your next collaboration.
                        </p>
                    </div>
                </div>

                <form onSubmit={handleCreateTeam} className="mt-4 flex flex-col gap-3 sm:flex-row">
                    <div className="relative min-w-0 flex-1">
                        <Code2
                            size={18}
                            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#756B62]"
                            aria-hidden="true"
                        />

                        <input
                            type="text"
                            placeholder="Enter your team name"
                            value={teamName}
                            onChange={(event) => setTeamName(event.target.value)}
                            maxLength={100}
                            aria-label="Team name"
                            className="h-11 w-full rounded-xl border border-[#E5D9CB] bg-white pl-11 pr-4 text-sm text-[#29231F] outline-none transition placeholder:text-[#A39A91] focus:border-[#008F86] focus:ring-4 focus:ring-[#008F86]/10"
                        />
                    </div>

                    <button
                        type="submit"
                        disabled={creating || !teamName.trim()}
                        className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#007F79] px-5 text-sm font-bold text-white shadow-md transition-all duration-200 hover:bg-[#005F5A] hover:shadow-lg disabled:cursor-not-allowed disabled:opacity-50"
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
                        className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2.5 text-sm font-medium text-emerald-700"
                    >
                        <Check size={17} aria-hidden="true" />
                        {message}
                    </div>
                )}

                {error && (
                    <div
                        role="alert"
                        className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-rose-50 px-3 py-2.5 text-sm text-rose-700"
                    >
                        <span>{error}</span>

                        <button
                            type="button"
                            onClick={() => setError("")}
                            className="shrink-0 rounded-lg p-1 transition hover:bg-rose-100"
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
                        <h2 className="text-xl font-bold text-[#29231F]">Your teams</h2>

                        <p className="mt-1 text-sm text-[#756B62]">
                            Your collaboration workspaces in one place.
                        </p>
                    </div>

                    <div className="relative w-full sm:max-w-xs">
                        <Search
                            size={18}
                            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#756B62]"
                            aria-hidden="true"
                        />

                        <input
                            type="search"
                            value={searchTerm}
                            onChange={(event) => setSearchTerm(event.target.value)}
                            placeholder="Search teams..."
                            aria-label="Search teams"
                            className="h-11 w-full rounded-xl border border-[#E5D9CB] bg-white pl-10 pr-4 text-sm text-[#29231F] outline-none transition placeholder:text-[#A39A91] focus:border-[#008F86] focus:ring-4 focus:ring-[#008F86]/10"
                        />
                    </div>
                </div>

                {/* Loading state */}
                {loading ? (
                    <div className="mt-6 flex min-h-48 flex-col items-center justify-center rounded-2xl border border-[#E5D9CB] bg-white">
                        <LoaderCircle
                            size={28}
                            className="animate-spin text-[#007F79]"
                            aria-hidden="true"
                        />

                        <p className="mt-3 text-sm text-[#756B62]">Loading your teams...</p>
                    </div>
                ) : error && teams.length === 0 ? (
                    <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center">
                        <p className="font-semibold text-rose-800">Unable to load your teams</p>

                        <p className="mt-2 text-sm text-rose-700">
                            Check your connection and try again.
                        </p>

                        <button
                            type="button"
                            onClick={fetchTeams}
                            className="mt-4 rounded-xl bg-[#007F79] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#006963]"
                        >
                            Try again
                        </button>
                    </div>
                ) : filteredTeams.length === 0 ? (
                    <div className="mt-6 flex min-h-56 flex-col items-center justify-center rounded-2xl border border-dashed border-[#D8CFC4] bg-white px-5 text-center">
                        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E6F4F2] text-[#007F79]">
                            {searchTerm ? (
                                <Search size={25} aria-hidden="true" />
                            ) : (
                                <UsersRound size={25} aria-hidden="true" />
                            )}
                        </div>

                        <h3 className="mt-4 font-bold text-[#29231F]">
                            {searchTerm ? "No matching teams" : "No teams yet"}
                        </h3>

                        <p className="mt-2 max-w-sm text-sm text-[#756B62]">
                            {searchTerm
                                ? "Try another search term."
                                : "Create your first team to start collaborating with your teammates."}
                        </p>

                        {searchTerm && (
                            <button
                                type="button"
                                onClick={() => setSearchTerm("")}
                                className="mt-4 text-sm font-semibold text-[#007F79] hover:underline"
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

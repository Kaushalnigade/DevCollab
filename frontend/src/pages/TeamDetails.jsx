import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, LoaderCircle, Mail, ShieldCheck, Trash2, UserPlus, Users } from "lucide-react";
import api from "../services/api";
import ConfirmationDialog from "../components/ConfirmationDialog";
import { useConfirmation } from "../hooks/useConfirmation";
import { useAuth } from "../hooks/useAuth";

export default function TeamDetails() {
    const { confirmation, confirm, resolveConfirmation } = useConfirmation();
    const { teamId } = useParams();
    const { token } = useAuth();
    const teamKey = `${token || ""}:${teamId}`;
    const [teamState, setTeamState] = useState({ key: "", team: null, error: "" });
    const team = teamState.key === teamKey ? teamState.team : null;
    const loading = teamState.key !== teamKey;
    const [memberEmail, setMemberEmail] = useState("");
    const [saving, setSaving] = useState(false);
    const [removingId, setRemovingId] = useState("");
    const [actionError, setActionError] = useState("");
    const error = teamState.key === teamKey ? teamState.error || actionError : "";
    const [message, setMessage] = useState("");

    const fetchTeam = useCallback(
        async (signal) => {
            const response = await api.get(`/teams/${teamId}`, signal ? { signal } : undefined);
            return response.data;
        },
        [teamId]
    );

    useEffect(() => {
        const controller = new AbortController();
        fetchTeam(controller.signal)
            .then((teamData) => {
                if (!controller.signal.aborted)
                    setTeamState({ key: teamKey, team: teamData, error: "" });
            })
            .catch((err) => {
                if (!controller.signal.aborted)
                    setTeamState({
                        key: teamKey,
                        team: null,
                        error: err.response?.data?.message || "Failed to load this team.",
                    });
            });
        return () => controller.abort();
    }, [fetchTeam, teamKey]);

    const handleAddMember = async (event) => {
        event.preventDefault();
        const email = memberEmail.trim();
        if (!email) return;
        setSaving(true);
        setActionError("");
        setMessage("");
        try {
            await api.post(`/teams/${teamId}/members`, { email });
            setMemberEmail("");
            const teamData = await fetchTeam();
            setTeamState({ key: teamKey, team: teamData, error: "" });
            setMessage(`${email} was added to the team.`);
        } catch (err) {
            setActionError(err.response?.data?.message || "Failed to add member.");
        } finally {
            setSaving(false);
        }
    };

    const handleRemoveMember = async (member) => {
        if (
            !(await confirm(
                `Remove ${member.name || member.email} from this team?`,
                "Remove member"
            ))
        )
            return;
        setRemovingId(member._id);
        setActionError("");
        setMessage("");
        try {
            await api.delete(`/teams/${teamId}/members/${member._id}`);
            setTeamState((current) =>
                current.key === teamKey && current.team
                    ? {
                          ...current,
                          team: {
                              ...current.team,
                              members: current.team.members.filter(
                                  (item) => item._id !== member._id
                              ),
                          },
                      }
                    : current
            );
            setMessage(`${member.name || member.email} was removed from the team.`);
        } catch (err) {
            setActionError(
                err.response?.data?.message || "Only the team creator can remove members."
            );
        } finally {
            setRemovingId("");
        }
    };

    if (loading)
        return (
            <div className="flex min-h-64 items-center justify-center gap-2 text-sm text-muted-foreground">
                <LoaderCircle className="size-4 animate-spin" />
                Loading team…
            </div>
        );
    if (!team)
        return (
            <section className="card-surface p-6">
                <h1 className="text-lg font-semibold">Team unavailable</h1>
                <p role="alert" className="mt-2 text-sm text-danger">
                    {error || "Team not found."}
                </p>
                <Link
                    to="/teams"
                    className="mt-4 inline-flex items-center gap-2 text-sm text-primary"
                >
                    <ArrowLeft className="size-4" />
                    Back to teams
                </Link>
            </section>
        );

    const creator = team.createdBy || {};
    const members = Array.isArray(team.members) ? team.members : [];
    const isCreator = (member) => String(member._id) === String(creator._id);

    return (
        <div className="mx-auto max-w-5xl space-y-6">
            <ConfirmationDialog request={confirmation} onResolve={resolveConfirmation} />
            <Link
                to="/teams"
                className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
            >
                <ArrowLeft className="size-4" />
                All teams
            </Link>
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <p className="text-xs font-medium uppercase tracking-wider text-primary">
                        Team workspace
                    </p>
                    <h1 className="mt-1 text-2xl font-semibold">{team.name}</h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Manage members and access for this collaboration team.
                    </p>
                </div>
                <span className="inline-flex items-center gap-2 rounded-full bg-secondary px-3 py-1.5 text-sm text-secondary-foreground">
                    <Users className="size-4" />
                    {members.length} {members.length === 1 ? "member" : "members"}
                </span>
            </header>
            {(error || message) && (
                <div
                    role={error ? "alert" : "status"}
                    className={`flex items-center justify-between gap-3 rounded-md border px-4 py-3 text-sm ${error ? "border-danger/30 bg-danger-soft text-danger" : "border-success/30 bg-success-soft text-success"}`}
                >
                    <span>{error || message}</span>
                    <button
                        onClick={() => {
                            setActionError("");
                            setMessage("");
                        }}
                        aria-label="Dismiss message"
                    >
                        ×
                    </button>
                </div>
            )}
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
                <section className="card-surface overflow-hidden">
                    <header className="flex items-center justify-between border-b border-border px-4 py-3">
                        <div>
                            <h2 className="text-sm font-semibold">Team members</h2>
                            <p className="text-xs text-muted-foreground">
                                People with access to this workspace
                            </p>
                        </div>
                        <Users className="size-4 text-muted-foreground" />
                    </header>
                    {members.length === 0 ? (
                        <p className="p-8 text-center text-sm text-muted-foreground">
                            No members found.
                        </p>
                    ) : (
                        <ul className="divide-y divide-border">
                            {members.map((member) => (
                                <li key={member._id} className="flex items-center gap-3 px-4 py-3">
                                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-secondary-foreground">
                                        {(member.name || member.email || "?")
                                            .split(/\s|@/)
                                            .slice(0, 2)
                                            .map((part) => part[0])
                                            .join("")
                                            .toUpperCase()}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-sm font-medium">
                                            {member.name || "DevCollab member"}
                                        </p>
                                        <p className="truncate text-xs text-muted-foreground">
                                            {member.email}
                                        </p>
                                    </div>
                                    {isCreator(member) ? (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-1 text-xs text-primary">
                                            <ShieldCheck className="size-3.5" />
                                            Owner
                                        </span>
                                    ) : (
                                        <button
                                            onClick={() => handleRemoveMember(member)}
                                            disabled={!!removingId}
                                            className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:border-danger/40 hover:bg-danger-soft hover:text-danger disabled:opacity-50"
                                        >
                                            {removingId === member._id ? (
                                                <LoaderCircle className="size-3.5 animate-spin" />
                                            ) : (
                                                <Trash2 className="size-3.5" />
                                            )}
                                            Remove
                                        </button>
                                    )}
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
                <aside className="space-y-5">
                    <section className="card-surface overflow-hidden">
                        <header className="border-b border-border px-4 py-3">
                            <h2 className="text-sm font-semibold">Created by</h2>
                        </header>
                        <div className="flex items-center gap-3 p-4">
                            <span className="flex size-10 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary">
                                {(creator.name || "DC")
                                    .split(" ")
                                    .map((part) => part[0])
                                    .join("")
                                    .slice(0, 2)
                                    .toUpperCase()}
                            </span>
                            <div className="min-w-0">
                                <p className="truncate text-sm font-medium">
                                    {creator.name || "Team owner"}
                                </p>
                                <p className="truncate text-xs text-muted-foreground">
                                    {creator.email}
                                </p>
                            </div>
                        </div>
                    </section>
                    <section className="card-surface overflow-hidden">
                        <header className="border-b border-border px-4 py-3">
                            <h2 className="flex items-center gap-2 text-sm font-semibold">
                                <UserPlus className="size-4 text-primary" />
                                Add a member
                            </h2>
                            <p className="mt-1 text-xs text-muted-foreground">
                                Add an existing DevCollab user by email
                            </p>
                        </header>
                        <form onSubmit={handleAddMember} className="space-y-3 p-4">
                            <label htmlFor="member-email" className="sr-only">
                                Member email
                            </label>
                            <div className="relative">
                                <Mail className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                                <input
                                    id="member-email"
                                    type="email"
                                    required
                                    value={memberEmail}
                                    onChange={(e) => setMemberEmail(e.target.value)}
                                    placeholder="name@example.com"
                                    className="h-10 w-full rounded-md border border-input bg-card pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                                />
                            </div>
                            <button
                                disabled={saving || !memberEmail.trim()}
                                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md action-primary px-3 text-sm font-medium"
                            >
                                {saving ? (
                                    <LoaderCircle className="size-4 animate-spin" />
                                ) : (
                                    <UserPlus className="size-4" />
                                )}
                                {saving ? "Adding member…" : "Add member"}
                            </button>
                        </form>
                    </section>
                </aside>
            </div>
        </div>
    );
}

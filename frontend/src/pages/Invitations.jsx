import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import api, { WORKSPACE_READ_TIMEOUT } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import { Check, Clock, LoaderCircle, Mail, Send, Users, UserRound, X } from "lucide-react";

const EMPTY_ITEMS = [];
const statusTones = {
    pending: "bg-warning-soft text-warning",
    accepted: "bg-success-soft text-success",
    rejected: "bg-danger-soft text-danger",
};

function Invitations() {
    const [searchParams] = useSearchParams();
    const targetInvitationId = searchParams.get("invitationId");
    const { token } = useAuth();
    const [reload, setReload] = useState(0);
    const [invitationState, setInvitationState] = useState(null);
    const [teamState, setTeamState] = useState(null);
    const currentInvitations =
        invitationState?.token === token && invitationState?.reload === reload
            ? invitationState
            : null;
    const currentTeams =
        teamState?.token === token && teamState?.reload === reload ? teamState : null;
    const invitations = currentInvitations?.items ?? EMPTY_ITEMS;
    const teams = currentTeams?.items ?? EMPTY_ITEMS;
    const loading = Boolean(token) && !currentInvitations;
    const teamsLoading = Boolean(token) && !currentTeams;
    const reloadLists = () => setReload((value) => value + 1);
    const targetKey = token && targetInvitationId ? `${token}:${targetInvitationId}` : "";
    const [targetState, setTargetState] = useState({
        key: "",
        invitation: null,
        loading: false,
        error: "",
    });
    const activeTarget = targetState.key === targetKey ? targetState : null;
    const targetInvitation = activeTarget?.invitation || null;
    const targetInvitationLoading = Boolean(targetKey) && (!activeTarget || activeTarget.loading);
    const targetInvitationError = activeTarget?.error || "";
    const [email, setEmail] = useState("");
    const [teamId, setTeamId] = useState("");
    const selectedTeamId = teams.some((team) => team._id === teamId) ? teamId : "";
    const [sending, setSending] = useState(false);
    const [processingId, setProcessingId] = useState("");

    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    useEffect(() => {
        if (
            loading ||
            !targetInvitationId ||
            !invitations.some((item) => item._id === targetInvitationId)
        )
            return undefined;
        const frame = window.requestAnimationFrame(() => {
            const target = document.getElementById(`invitation-${targetInvitationId}`);
            target?.scrollIntoView({ behavior: "smooth", block: "center" });
            target?.focus({ preventScroll: true });
        });
        return () => window.cancelAnimationFrame(frame);
    }, [loading, invitations, targetInvitationId]);

    useEffect(() => {
        if (!targetKey) return undefined;

        const controller = new AbortController();
        api.get(`/invitations/${targetInvitationId}`, {
            signal: controller.signal,
            timeout: WORKSPACE_READ_TIMEOUT,
        })
            .then((response) => {
                if (!controller.signal.aborted)
                    setTargetState({
                        key: targetKey,
                        invitation: response.data,
                        loading: false,
                        error: "",
                    });
            })
            .catch((requestError) => {
                if (!controller.signal.aborted)
                    setTargetState({
                        key: targetKey,
                        invitation: null,
                        loading: false,
                        error:
                            requestError.response?.data?.message ||
                            "This invitation could not be opened.",
                    });
            });

        return () => controller.abort();
    }, [targetInvitationId, targetKey]);

    useEffect(() => {
        if (!token) return;
        const controller = new AbortController();
        const options = { signal: controller.signal, timeout: WORKSPACE_READ_TIMEOUT };
        const readList = (url, setState, label) =>
            api
                .get(url, options)
                .then(({ data }) => {
                    if (!controller.signal.aborted) {
                        setState({
                            token,
                            reload,
                            items: Array.isArray(data) ? data : data?.teams || [],
                        });
                    }
                })
                .catch((requestError) => {
                    if (!controller.signal.aborted) {
                        setState({
                            token,
                            reload,
                            error:
                                requestError.response?.data?.message ||
                                "Failed to load " + label + ".",
                        });
                    }
                });

        readList("/invitations/pending", setInvitationState, "invitations");
        readList("/teams", setTeamState, "teams");
        return () => controller.abort();
    }, [reload, token]);

    const handleSendInvitation = async (event) => {
        event.preventDefault();

        const normalizedEmail = email.trim().toLowerCase();

        if (!selectedTeamId) {
            setError("Please select a team.");
            setSuccess("");
            return;
        }

        if (!normalizedEmail) {
            setError("Please enter the recipient's email address.");
            setSuccess("");
            return;
        }

        try {
            setSending(true);
            setError("");
            setSuccess("");

            const response = await api.post("/invitations", {
                teamId: selectedTeamId,
                email: normalizedEmail,
            });

            setEmail("");

            setSuccess(response.data?.message || "Invitation sent successfully!");
        } catch (error) {
            console.error("Failed to send invitation:", error);

            setError(
                error.response?.data?.message || "Failed to send invitation. Please try again."
            );
        } finally {
            setSending(false);
        }
    };

    const handleInvitationAction = async (invitationId, action) => {
        try {
            setProcessingId(invitationId);
            setError("");
            setSuccess("");

            const response = await api.patch(`/invitations/${invitationId}/${action}`);

            setInvitationState((current) =>
                current?.token === token && current.items
                    ? {
                          ...current,
                          items: current.items.filter(
                              (invitation) => invitation._id !== invitationId
                          ),
                      }
                    : current
            );

            setSuccess(
                response.data?.message ||
                    (action === "accept"
                        ? "Invitation accepted successfully!"
                        : "Invitation declined successfully!")
            );
        } catch (error) {
            console.error(`Failed to ${action} invitation:`, error);

            setError(
                error.response?.data?.message || `Failed to ${action} invitation. Please try again.`
            );
        } finally {
            setProcessingId("");
        }
    };

    const formatDate = (date) => {
        if (!date) return "Date unavailable";

        const parsedDate = new Date(date);

        if (Number.isNaN(parsedDate.getTime())) {
            return "Date unavailable";
        }

        return parsedDate.toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric",
        });
    };

    return (
        <div className="min-h-full bg-background px-4 py-6 sm:px-6 lg:px-8">
            {/* Page heading */}
            <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-primary">
                        <Users size={15} aria-hidden="true" />
                        Workspace
                    </div>

                    <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground">
                        Invitations
                    </h1>

                    <p className="mt-2 text-sm text-muted-foreground sm:text-base">
                        Invite teammates and manage your team invitations.
                    </p>
                </div>

                <div className="flex h-11 items-center gap-2 self-start rounded-xl border border-border bg-card px-4 text-sm text-muted-foreground">
                    <Users size={17} className="text-primary" />
                    <span>
                        {loading || currentInvitations?.error ? "—" : invitations.length} pending
                    </span>
                </div>
            </section>

            {/* Feedback messages */}
            {success && (
                <div
                    role="status"
                    className="mt-6 flex items-start gap-2 rounded-xl border border-success/30 bg-success-soft px-4 py-3 text-sm font-medium text-success"
                >
                    <Check size={18} className="mt-0.5 shrink-0" />
                    <span>{success}</span>

                    <button
                        type="button"
                        onClick={() => setSuccess("")}
                        className="ml-auto rounded-lg p-1 hover:bg-success/10"
                        aria-label="Dismiss success message"
                    >
                        <X size={16} />
                    </button>
                </div>
            )}

            {error && (
                <div
                    role="alert"
                    className="mt-6 flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm font-medium text-danger"
                >
                    <X size={18} className="mt-0.5 shrink-0" />
                    <span>{error}</span>

                    <button
                        type="button"
                        onClick={() => setError("")}
                        className="ml-auto rounded-lg p-1 hover:bg-danger/10"
                        aria-label="Dismiss error message"
                    >
                        <X size={16} />
                    </button>
                </div>
            )}

            {/* Send invitation */}
            <section className="mt-7 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
                <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                        <Mail size={21} aria-hidden="true" />
                    </div>

                    <div>
                        <h2 className="font-bold text-foreground">Send an invitation</h2>

                        <p className="mt-0.5 text-sm text-muted-foreground">
                            Invite an existing DevCollab user to join your team.
                        </p>
                    </div>
                </div>

                <form
                    onSubmit={handleSendInvitation}
                    className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)_auto]"
                >
                    <div>
                        <label
                            htmlFor="invitation-team"
                            className="mb-2 block text-sm font-semibold text-foreground"
                        >
                            Select team
                        </label>

                        <select
                            id="invitation-team"
                            value={selectedTeamId}
                            onChange={(event) => setTeamId(event.target.value)}
                            disabled={teamsLoading || teams.length === 0 || sending}
                            className="h-11 w-full rounded-xl field-surface px-3 text-sm outline-none transition focus:ring-2 focus:ring-ring"
                        >
                            <option value="">
                                {teamsLoading
                                    ? "Loading teams..."
                                    : teams.length === 0
                                      ? "No teams available"
                                      : "Choose a team"}
                            </option>

                            {teams.map((team) => (
                                <option key={team._id} value={team._id}>
                                    {team.name}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label
                            htmlFor="invitation-email"
                            className="mb-2 block text-sm font-semibold text-foreground"
                        >
                            Recipient email
                        </label>

                        <input
                            id="invitation-email"
                            type="email"
                            autoComplete="email"
                            placeholder="teammate@example.com"
                            value={email}
                            onChange={(event) => setEmail(event.target.value)}
                            disabled={sending}
                            required
                            className="h-11 w-full rounded-xl field-surface px-4 text-sm outline-none transition focus:ring-2 focus:ring-ring"
                        />
                    </div>

                    <div className="flex items-end">
                        <button
                            type="submit"
                            disabled={sending || teamsLoading || !selectedTeamId || !email.trim()}
                            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl action-primary px-5 text-sm font-bold shadow-md transition-all duration-200 enabled:hover:shadow-lg disabled:cursor-not-allowed md:w-auto"
                        >
                            {sending ? (
                                <>
                                    <LoaderCircle
                                        size={17}
                                        className="animate-spin"
                                        aria-hidden="true"
                                    />
                                    Sending...
                                </>
                            ) : (
                                <>
                                    <Send size={17} aria-hidden="true" />
                                    Send invitation
                                </>
                            )}
                        </button>
                    </div>
                </form>

                {currentTeams?.error && (
                    <div
                        role="alert"
                        className="mt-3 flex flex-wrap items-center gap-3 text-sm text-danger"
                    >
                        <p>{currentTeams.error}</p>
                        <button
                            type="button"
                            className="action-secondary rounded-md px-2 py-1 text-xs"
                            onClick={reloadLists}
                        >
                            Retry loading teams
                        </button>
                    </div>
                )}
                <p className="mt-3 text-xs leading-5 text-muted-foreground">
                    The recipient must already have a DevCollab account. Your backend currently
                    allows only the team creator to send invitations.
                </p>
            </section>

            {/* Pending invitations */}
            <section className="mt-9">
                <div className="mb-4">
                    <h2 className="text-xl font-bold text-foreground">Pending invitations</h2>

                    <p className="mt-1 text-sm text-muted-foreground">
                        Teams that want you on board.
                    </p>
                </div>

                {targetInvitationId &&
                    !invitations.some((item) => item._id === targetInvitationId) && (
                        <div
                            className="mb-5 rounded-2xl border border-primary/35 bg-card p-5 shadow-sm"
                            aria-live="polite"
                        >
                            {targetInvitationLoading ? (
                                <div className="flex items-center gap-3 text-sm text-muted-foreground">
                                    <LoaderCircle size={18} className="animate-spin text-primary" />
                                    Loading linked invitation...
                                </div>
                            ) : targetInvitation ? (
                                <>
                                    <div className="flex flex-wrap items-start justify-between gap-3">
                                        <div>
                                            <p className="text-xs font-bold uppercase tracking-wide text-primary">
                                                Linked invitation
                                            </p>
                                            <h3 className="mt-1 text-lg font-bold text-foreground">
                                                {targetInvitation.team?.name || "Team invitation"}
                                            </h3>
                                        </div>
                                        <span
                                            className={
                                                "rounded-full px-3 py-1 text-xs font-bold capitalize " +
                                                (statusTones[targetInvitation.status] ??
                                                    "bg-muted text-muted-foreground")
                                            }
                                        >
                                            {targetInvitation.status || "unknown"}
                                        </span>
                                    </div>
                                    <div className="mt-4 grid gap-3 text-sm text-muted-foreground sm:grid-cols-2">
                                        <p>
                                            <span className="font-semibold text-foreground">
                                                From:
                                            </span>{" "}
                                            {targetInvitation.sender?.name ||
                                                targetInvitation.sender?.email ||
                                                "Unknown"}
                                        </p>
                                        <p>
                                            <span className="font-semibold text-foreground">
                                                To:
                                            </span>{" "}
                                            {targetInvitation.receiver?.name ||
                                                targetInvitation.receiver?.email ||
                                                "Unknown"}
                                        </p>
                                        <p>
                                            <span className="font-semibold text-foreground">
                                                Created:
                                            </span>{" "}
                                            {formatDate(targetInvitation.createdAt)}
                                        </p>
                                    </div>
                                </>
                            ) : (
                                <p role="status" className="text-sm text-muted-foreground">
                                    {targetInvitationError ||
                                        "The linked invitation is unavailable."}
                                </p>
                            )}
                        </div>
                    )}

                {loading ? (
                    <div
                        role="status"
                        className="flex min-h-44 flex-col items-center justify-center rounded-2xl border border-border bg-card"
                    >
                        <LoaderCircle
                            size={28}
                            className="animate-spin text-primary"
                            aria-hidden="true"
                        />
                        <p className="mt-3 text-sm text-muted-foreground">Loading invitations...</p>
                    </div>
                ) : currentInvitations?.error ? (
                    <div
                        role="alert"
                        className="rounded-2xl border border-danger/30 bg-danger-soft p-5 text-sm text-danger"
                    >
                        <p>{currentInvitations.error}</p>
                        <button
                            type="button"
                            className="action-secondary mt-3 rounded-md px-3 py-2"
                            onClick={reloadLists}
                        >
                            Retry loading invitations
                        </button>
                    </div>
                ) : invitations.length === 0 ? (
                    <div className="flex min-h-52 flex-col items-center justify-center rounded-2xl border border-dashed border-input bg-card px-5 text-center">
                        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-soft text-primary">
                            <Mail size={25} aria-hidden="true" />
                        </div>

                        <h3 className="mt-4 font-bold text-foreground">No pending invitations</h3>

                        <p className="mt-2 max-w-sm text-sm text-muted-foreground">
                            When someone invites you to a team, the invitation will appear here.
                        </p>
                    </div>
                ) : (
                    <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
                        <div className="flex items-center justify-between border-b border-border px-4 py-4 sm:px-5">
                            <h3 className="font-bold text-foreground">Received invitations</h3>

                            <span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary">
                                {invitations.length} pending
                            </span>
                        </div>

                        <div className="divide-y divide-border">
                            {invitations.map((invitation) => {
                                const busy = processingId === invitation._id;
                                const senderName =
                                    invitation.sender?.name ||
                                    invitation.sender?.email ||
                                    "A team member";

                                const teamName = invitation.team?.name || "Unknown team";

                                return (
                                    <article
                                        key={invitation._id}
                                        id={`invitation-${invitation._id}`}
                                        tabIndex={-1}
                                        className={`flex scroll-mt-24 flex-col justify-between gap-4 px-4 py-5 outline-none transition-colors hover:bg-surface focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:flex-row sm:items-center sm:px-5 ${targetInvitationId === invitation._id ? "bg-primary-soft" : ""}`}
                                    >
                                        <div className="flex min-w-0 items-start gap-3">
                                            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-primary/35 bg-primary-soft text-sm font-bold text-primary">
                                                {senderName
                                                    .split(/\s+/)
                                                    .map((part) => part[0])
                                                    .join("")
                                                    .slice(0, 2)
                                                    .toUpperCase()}
                                            </div>

                                            <div className="min-w-0">
                                                <h3 className="break-words font-bold text-foreground">
                                                    {teamName}
                                                </h3>

                                                <p className="mt-1 text-sm text-muted-foreground">
                                                    Invited by{" "}
                                                    <span className="font-semibold text-foreground">
                                                        {senderName}
                                                    </span>
                                                </p>

                                                {invitation.sender?.email && (
                                                    <p className="mt-0.5 break-all text-xs text-muted-foreground">
                                                        {invitation.sender.email}
                                                    </p>
                                                )}

                                                <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                                                    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 font-medium text-muted-foreground">
                                                        <UserRound size={13} aria-hidden="true" />
                                                        Team member
                                                    </span>

                                                    <span className="inline-flex items-center gap-1">
                                                        <Clock size={13} aria-hidden="true" />
                                                        {formatDate(invitation.createdAt)}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="flex shrink-0 gap-2 sm:pl-4">
                                            <button
                                                type="button"
                                                disabled={busy || Boolean(processingId)}
                                                onClick={() =>
                                                    handleInvitationAction(invitation._id, "reject")
                                                }
                                                className="inline-flex h-10 flex-1 items-center justify-center gap-2 action-secondary rounded-xl px-4 text-sm font-semibold transition enabled:hover:border-danger/30 enabled:hover:bg-danger-soft enabled:hover:text-danger sm:flex-none"
                                            >
                                                {busy ? (
                                                    <LoaderCircle
                                                        size={15}
                                                        className="animate-spin"
                                                    />
                                                ) : (
                                                    <X size={15} />
                                                )}
                                                Decline
                                            </button>

                                            <button
                                                type="button"
                                                disabled={busy || Boolean(processingId)}
                                                onClick={() =>
                                                    handleInvitationAction(invitation._id, "accept")
                                                }
                                                className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl action-primary px-4 text-sm font-bold shadow-sm transition disabled:cursor-not-allowed sm:flex-none"
                                            >
                                                {busy ? (
                                                    <LoaderCircle
                                                        size={15}
                                                        className="animate-spin"
                                                    />
                                                ) : (
                                                    <Check size={15} />
                                                )}
                                                Accept
                                            </button>
                                        </div>
                                    </article>
                                );
                            })}
                        </div>
                    </div>
                )}
            </section>
        </div>
    );
}

export default Invitations;

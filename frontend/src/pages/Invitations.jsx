import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import api from "../services/api";
import { useAuth } from "../hooks/useAuth";
import { Check, Clock, LoaderCircle, Mail, Send, Users, UserRound, X } from "lucide-react";

function Invitations() {
    const [searchParams] = useSearchParams();
    const targetInvitationId = searchParams.get("invitationId");
    const { token } = useAuth();
    const [invitationState, setInvitationState] = useState({ token: null, items: [] });
    const invitations = useMemo(
        () => (invitationState.token === token ? invitationState.items : []),
        [invitationState, token]
    );
    const [teamState, setTeamState] = useState({ token: null, items: [] });
    const teams = teamState.token === token ? teamState.items : [];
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
    const [loadingState, setLoadingState] = useState({ token: null, loading: true });
    const [teamsLoadingState, setTeamsLoadingState] = useState({ token: null, loading: true });
    const loading = loadingState.token !== token || loadingState.loading;
    const teamsLoading = teamsLoadingState.token !== token || teamsLoadingState.loading;
    const [email, setEmail] = useState("");
    const [teamId, setTeamId] = useState("");
    const [sending, setSending] = useState(false);
    const [processingId, setProcessingId] = useState("");

    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const fetchInvitations = useCallback(async (signal) => {
        const response = await api.get("/invitations/pending", signal ? { signal } : undefined);
        return Array.isArray(response.data) ? response.data : [];
    }, []);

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
        api.get(`/invitations/${targetInvitationId}`, { signal: controller.signal })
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

    const fetchTeams = useCallback(async (signal) => {
        const response = await api.get("/teams", signal ? { signal } : undefined);
        const data = response.data;
        return Array.isArray(data) ? data : data.teams || [];
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        fetchInvitations(controller.signal)
            .then((items) => {
                if (controller.signal.aborted) return;
                setInvitationState({ token, items });
                setLoadingState({ token, loading: false });
            })
            .catch((requestError) => {
                if (controller.signal.aborted) return;
                console.error("Failed to fetch invitations:", requestError);
                setError(requestError.response?.data?.message || "Failed to load invitations.");
                setLoadingState({ token, loading: false });
            });
        return () => controller.abort();
    }, [fetchInvitations, token]);

    useEffect(() => {
        const controller = new AbortController();
        fetchTeams(controller.signal)
            .then((items) => {
                if (!controller.signal.aborted) {
                    setTeamState({ token, items });
                    setTeamsLoadingState({ token, loading: false });
                }
            })
            .catch((requestError) => {
                if (controller.signal.aborted) return;
                console.error("Failed to fetch teams:", requestError);
                setError(
                    requestError.response?.data?.message ||
                        "Failed to load teams. Please refresh the page."
                );
                setTeamsLoadingState({ token, loading: false });
            });
        return () => controller.abort();
    }, [fetchTeams, token]);

    const handleSendInvitation = async (event) => {
        event.preventDefault();

        const normalizedEmail = email.trim().toLowerCase();

        if (!teamId) {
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
                teamId,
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
                current.token === token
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
        <div className="min-h-full bg-[var(--color-page)] px-4 py-6 sm:px-6 lg:px-8">
            {/* Page heading */}
            <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-[#007F79]">
                        <Users size={15} aria-hidden="true" />
                        Workspace
                    </div>

                    <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#29231F]">
                        Invitations
                    </h1>

                    <p className="mt-2 text-sm text-[#756B62] sm:text-base">
                        Invite teammates and manage your team invitations.
                    </p>
                </div>

                <div className="flex h-11 items-center gap-2 self-start rounded-xl border border-[#E5D9CB] bg-white px-4 text-sm text-[#756B62]">
                    <Users size={17} className="text-[#007F79]" />
                    <span>{invitations.length} pending</span>
                </div>
            </section>

            {/* Feedback messages */}
            {success && (
                <div
                    role="status"
                    className="mt-6 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
                >
                    <Check size={18} className="mt-0.5 shrink-0" />
                    <span>{success}</span>

                    <button
                        type="button"
                        onClick={() => setSuccess("")}
                        className="ml-auto rounded-lg p-1 hover:bg-emerald-100"
                        aria-label="Dismiss success message"
                    >
                        <X size={16} />
                    </button>
                </div>
            )}

            {error && (
                <div
                    role="alert"
                    className="mt-6 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800"
                >
                    <X size={18} className="mt-0.5 shrink-0" />
                    <span>{error}</span>

                    <button
                        type="button"
                        onClick={() => setError("")}
                        className="ml-auto rounded-lg p-1 hover:bg-rose-100"
                        aria-label="Dismiss error message"
                    >
                        <X size={16} />
                    </button>
                </div>
            )}

            {/* Send invitation */}
            <section className="mt-7 rounded-2xl border border-[#E5D9CB] bg-white p-4 shadow-sm sm:p-5">
                <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E6F4F2] text-[#007F79]">
                        <Mail size={21} aria-hidden="true" />
                    </div>

                    <div>
                        <h2 className="font-bold text-[#29231F]">Send an invitation</h2>

                        <p className="mt-0.5 text-sm text-[#756B62]">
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
                            className="mb-2 block text-sm font-semibold text-[#29231F]"
                        >
                            Select team
                        </label>

                        <select
                            id="invitation-team"
                            value={teamId}
                            onChange={(event) => setTeamId(event.target.value)}
                            disabled={teamsLoading || teams.length === 0 || sending}
                            className="h-11 w-full rounded-xl border border-[#E5D9CB] bg-white px-3 text-sm text-[#29231F] outline-none transition focus:border-[#007F79] focus:ring-4 focus:ring-[#007F79]/10 disabled:cursor-not-allowed disabled:bg-gray-50"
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
                            className="mb-2 block text-sm font-semibold text-[#29231F]"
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
                            className="h-11 w-full rounded-xl border border-[#E5D9CB] bg-white px-4 text-sm text-[#29231F] outline-none transition placeholder:text-[#A39A91] focus:border-[#007F79] focus:ring-4 focus:ring-[#007F79]/10 disabled:bg-gray-50"
                        />
                    </div>

                    <div className="flex items-end">
                        <button
                            type="submit"
                            disabled={sending || teamsLoading || !teamId || !email.trim()}
                            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#007F79] px-5 text-sm font-bold text-white shadow-md transition-all duration-200 hover:bg-[#005F5A] hover:shadow-lg disabled:cursor-not-allowed disabled:opacity-50 md:w-auto"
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

                <p className="mt-3 text-xs leading-5 text-[#756B62]">
                    The recipient must already have a DevCollab account. Your backend currently
                    allows only the team creator to send invitations.
                </p>
            </section>

            {/* Pending invitations */}
            <section className="mt-9">
                <div className="mb-4">
                    <h2 className="text-xl font-bold text-[#29231F]">Pending invitations</h2>

                    <p className="mt-1 text-sm text-[#756B62]">Teams that want you on board.</p>
                </div>

                {targetInvitationId &&
                    !invitations.some((item) => item._id === targetInvitationId) && (
                        <div
                            className="mb-5 rounded-2xl border border-[#B7E4DE] bg-white p-5 shadow-sm"
                            aria-live="polite"
                        >
                            {targetInvitationLoading ? (
                                <div className="flex items-center gap-3 text-sm text-[#756B62]">
                                    <LoaderCircle
                                        size={18}
                                        className="animate-spin text-[#007F79]"
                                    />
                                    Loading linked invitation...
                                </div>
                            ) : targetInvitation ? (
                                <>
                                    <div className="flex flex-wrap items-start justify-between gap-3">
                                        <div>
                                            <p className="text-xs font-bold uppercase tracking-wide text-[#007F79]">
                                                Linked invitation
                                            </p>
                                            <h3 className="mt-1 text-lg font-bold text-[#29231F]">
                                                {targetInvitation.team?.name || "Team invitation"}
                                            </h3>
                                        </div>
                                        <span className="rounded-full bg-[#E6F4F2] px-3 py-1 text-xs font-bold capitalize text-[#00534F]">
                                            {targetInvitation.status || "unknown"}
                                        </span>
                                    </div>
                                    <div className="mt-4 grid gap-3 text-sm text-[#756B62] sm:grid-cols-2">
                                        <p>
                                            <span className="font-semibold text-[#29231F]">
                                                From:
                                            </span>{" "}
                                            {targetInvitation.sender?.name ||
                                                targetInvitation.sender?.email ||
                                                "Unknown"}
                                        </p>
                                        <p>
                                            <span className="font-semibold text-[#29231F]">
                                                To:
                                            </span>{" "}
                                            {targetInvitation.receiver?.name ||
                                                targetInvitation.receiver?.email ||
                                                "Unknown"}
                                        </p>
                                        <p>
                                            <span className="font-semibold text-[#29231F]">
                                                Created:
                                            </span>{" "}
                                            {formatDate(targetInvitation.createdAt)}
                                        </p>
                                    </div>
                                </>
                            ) : (
                                <p role="status" className="text-sm text-[#756B62]">
                                    {targetInvitationError ||
                                        "The linked invitation is unavailable."}
                                </p>
                            )}
                        </div>
                    )}

                {loading ? (
                    <div className="flex min-h-44 flex-col items-center justify-center rounded-2xl border border-[#E5D9CB] bg-white">
                        <LoaderCircle
                            size={28}
                            className="animate-spin text-[#007F79]"
                            aria-hidden="true"
                        />
                        <p className="mt-3 text-sm text-[#756B62]">Loading invitations...</p>
                    </div>
                ) : invitations.length === 0 ? (
                    <div className="flex min-h-52 flex-col items-center justify-center rounded-2xl border border-dashed border-[#D8CFC4] bg-white px-5 text-center">
                        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E6F4F2] text-[#007F79]">
                            <Mail size={25} aria-hidden="true" />
                        </div>

                        <h3 className="mt-4 font-bold text-[#29231F]">No pending invitations</h3>

                        <p className="mt-2 max-w-sm text-sm text-[#756B62]">
                            When someone invites you to a team, the invitation will appear here.
                        </p>
                    </div>
                ) : (
                    <div className="overflow-hidden rounded-2xl border border-[#E5D9CB] bg-white shadow-sm">
                        <div className="flex items-center justify-between border-b border-[#E5D9CB] px-4 py-4 sm:px-5">
                            <h3 className="font-bold text-[#29231F]">Received invitations</h3>

                            <span className="rounded-full bg-[#E6F4F2] px-3 py-1 text-xs font-bold text-[#00534F]">
                                {invitations.length} pending
                            </span>
                        </div>

                        <div className="divide-y divide-[#E5D9CB]">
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
                                        className={`flex scroll-mt-24 flex-col justify-between gap-4 px-4 py-5 outline-none transition-colors hover:bg-[#FCFBF9] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#007F79] sm:flex-row sm:items-center sm:px-5 ${targetInvitationId === invitation._id ? "bg-[#E6F4F2]" : ""}`}
                                    >
                                        <div className="flex min-w-0 items-start gap-3">
                                            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#B7E4DE] bg-[#E6F4F2] text-sm font-bold text-[#00534F]">
                                                {senderName
                                                    .split(/\s+/)
                                                    .map((part) => part[0])
                                                    .join("")
                                                    .slice(0, 2)
                                                    .toUpperCase()}
                                            </div>

                                            <div className="min-w-0">
                                                <h3 className="break-words font-bold text-[#29231F]">
                                                    {teamName}
                                                </h3>

                                                <p className="mt-1 text-sm text-[#756B62]">
                                                    Invited by{" "}
                                                    <span className="font-semibold text-[#29231F]">
                                                        {senderName}
                                                    </span>
                                                </p>

                                                {invitation.sender?.email && (
                                                    <p className="mt-0.5 break-all text-xs text-[#756B62]">
                                                        {invitation.sender.email}
                                                    </p>
                                                )}

                                                <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-[#756B62]">
                                                    <span className="inline-flex items-center gap-1 rounded-full bg-[#F3F4F6] px-2.5 py-1 font-medium text-[#4B5563]">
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
                                                className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-[#E5D9CB] bg-white px-4 text-sm font-semibold text-[#29231F] transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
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
                                                className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-[#007F79] px-4 text-sm font-bold text-white shadow-sm transition hover:bg-[#005F5A] disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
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

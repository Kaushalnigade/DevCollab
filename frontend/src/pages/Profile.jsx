import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
    ArrowLeft,
    BadgeCheck,
    GraduationCap,
    LoaderCircle,
    LogOut,
    Mail,
    Save,
    UserRound,
    Link2,
    Pencil,
    Trash2,
    X,
} from "lucide-react";
import api from "../services/api";
import { useAuth } from "../hooks/useAuth";
import { useAuthCapability } from "../hooks/useAuthCapability";
import AccountVerificationForm from "../components/AccountVerificationForm";

const toForm = (user) => ({
    name: user.name || "",
    email: user.email || "",
    college: user.college || "",
    github: user.github || "",
    linkedin: user.linkedin || "",
    skills: (user.skills || []).join(", "),
});

export default function Profile() {
    const { token, logout } = useAuth();
    const navigate = useNavigate();
    const capability = useAuthCapability();
    const emailLocked = capability.enabled !== false;
    const [profileState, setProfileState] = useState({
        token: null,
        user: null,
        form: null,
        loading: true,
        error: "",
    });
    const currentProfile = profileState.token === token ? profileState : null;
    const user = currentProfile?.user || null;
    const form = currentProfile?.form || null;
    const loading = !currentProfile || currentProfile.loading;
    const loadError = currentProfile?.error || "";
    const [editing, setEditing] = useState(false);
    const [changingEmail, setChangingEmail] = useState(false);
    const [saving, setSaving] = useState(false);
    const [actionError, setActionError] = useState("");
    const error = loadError || actionError;
    const [notice, setNotice] = useState("");
    const [deleteNotice, setDeleteNotice] = useState("");

    const fetchProfile = useCallback(async (signal) => {
        const { data } = await api.get("/auth/me", signal ? { signal } : undefined);
        return data;
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        fetchProfile(controller.signal)
            .then((userData) => {
                if (!controller.signal.aborted)
                    setProfileState({
                        token,
                        user: userData,
                        form: toForm(userData),
                        loading: false,
                        error: "",
                    });
            })
            .catch((err) => {
                if (!controller.signal.aborted)
                    setProfileState({
                        token,
                        user: null,
                        form: null,
                        loading: false,
                        error: err.response?.data?.message || "Could not load your profile.",
                    });
            });
        return () => controller.abort();
    }, [fetchProfile, token]);

    const updateForm = (nextForm) => {
        setProfileState((current) =>
            current.token === token && current.user ? { ...current, form: nextForm } : current
        );
    };
    const initials = (user?.name || user?.email || "DC")
        .split(/[\s@]+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0])
        .join("")
        .toUpperCase();
    const save = async (event) => {
        event.preventDefault();
        if (saving || capability.enabled === undefined) return;
        setSaving(true);
        setActionError("");
        setNotice("");
        try {
            const { email, ...fields } = form;
            const { data } = await api.patch("/auth/me", {
                ...fields,
                ...(emailLocked ? {} : { email }),
                skills: form.skills
                    .split(",")
                    .map((skill) => skill.trim())
                    .filter(Boolean),
            });
            setProfileState((current) =>
                current.token === token ? { ...current, user: data, form: toForm(data) } : current
            );
            window.dispatchEvent(new CustomEvent("devcollab:profile-updated", { detail: data }));
            setEditing(false);
            setNotice("Profile saved.");
        } catch (err) {
            if (
                err.response?.status === 400 &&
                err.response?.data?.message === "Email changes are unavailable."
            )
                capability.retry();
            setActionError(err.response?.data?.message || "Could not save your profile.");
        } finally {
            setSaving(false);
        }
    };
    const logoutSection = (
        <section
            aria-labelledby="profile-logout-title"
            className="card-surface flex flex-wrap items-center justify-between gap-4 p-5"
        >
            <div>
                <h2 id="profile-logout-title" className="font-semibold">
                    Logout
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                    Sign out of DevCollab on this device.
                </p>
            </div>
            <button
                type="button"
                onClick={() => {
                    logout();
                    navigate("/login", { replace: true });
                }}
                className="action-primary inline-flex h-10 w-full items-center justify-center gap-2 rounded-md px-4 text-sm font-medium sm:w-auto"
            >
                <LogOut className="size-4" aria-hidden="true" />
                Logout
            </button>
        </section>
    );
    if (loading)
        return (
            <div className="mx-auto max-w-3xl space-y-6">
                <div className="flex min-h-64 items-center justify-center gap-2 text-sm text-muted-foreground">
                    <LoaderCircle className="size-4 animate-spin" />
                    Loading profile…
                </div>
                {logoutSection}
            </div>
        );
    if (!user)
        return (
            <div className="mx-auto max-w-2xl space-y-6">
                <section className="card-surface p-6">
                    <h1 className="text-xl font-semibold">Profile unavailable</h1>
                    <p role="alert" className="mt-2 text-sm text-danger">
                        {error || "Profile not found."}
                    </p>
                </section>
                {logoutSection}
            </div>
        );
    const fields = [
        ["Email", "email", Mail],
        ["College", "college", GraduationCap],
        ["GitHub URL", "github", Link2],
        ["LinkedIn URL", "linkedin", BadgeCheck],
        ["Skills (comma separated)", "skills", UserRound],
    ];
    return (
        <div className="mx-auto max-w-3xl space-y-6">
            <Link
                to="/dashboard"
                className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
            >
                <ArrowLeft className="size-4" />
                Back to dashboard
            </Link>
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <p className="text-xs font-medium uppercase tracking-wider text-primary">
                        Account
                    </p>
                    <h1 className="mt-1 text-2xl font-semibold">My profile</h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Update the details your teammates see
                    </p>
                </div>
                {!editing && !changingEmail && (
                    <button
                        type="button"
                        onClick={() => {
                            updateForm(toForm(user));
                            setEditing(true);
                            setNotice("");
                        }}
                        className="inline-flex h-9 items-center gap-2 rounded-md action-secondary px-3 text-sm"
                    >
                        <Pencil className="size-4" />
                        Edit profile
                    </button>
                )}
            </header>
            {error && (
                <p
                    role="alert"
                    className="rounded-md border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger"
                >
                    {error}
                </p>
            )}
            {notice && (
                <p
                    role="status"
                    className="rounded-md border border-success/30 bg-success-soft px-4 py-3 text-sm text-success"
                >
                    {notice}
                </p>
            )}
            {capability.error && (
                <p role="alert" className="text-sm text-danger">
                    Profile editing settings could not be loaded.{" "}
                    <button
                        type="button"
                        onClick={capability.retry}
                        className="font-medium underline"
                    >
                        Try again
                    </button>
                </p>
            )}
            <section className="card-surface overflow-hidden">
                <div className="flex items-center gap-4 border-b border-border bg-surface p-6">
                    <span className="flex size-16 items-center justify-center rounded-full border border-border bg-secondary text-xl font-semibold text-secondary-foreground">
                        {initials}
                    </span>
                    <div>
                        <h2 className="text-xl font-semibold">{user.name}</h2>
                        <p className="mt-1 text-sm text-muted-foreground">
                            {user.role || "Member"}
                        </p>
                        {capability.enabled && (
                            <p className="mt-1 text-sm text-muted-foreground">
                                {user.emailVerifiedAt
                                    ? "Email verified"
                                    : "Email verification pending"}
                            </p>
                        )}
                    </div>
                </div>
                {editing ? (
                    <form onSubmit={save} className="space-y-4 p-5">
                        <label className="block">
                            <span className="mb-1 block text-xs text-muted-foreground">Name</span>
                            <input
                                required
                                maxLength={100}
                                value={form.name}
                                onChange={(e) => updateForm({ ...form, name: e.target.value })}
                                className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm"
                            />
                        </label>
                        {fields.map(([label, key, Icon]) => (
                            <label key={key} className="block">
                                <span className="mb-1 flex items-center gap-2 text-xs text-muted-foreground">
                                    <Icon className="size-3.5" />
                                    {label}
                                </span>
                                <input
                                    type={key === "email" ? "email" : "text"}
                                    maxLength={300}
                                    value={form[key]}
                                    readOnly={key === "email" && emailLocked}
                                    onChange={(e) => updateForm({ ...form, [key]: e.target.value })}
                                    className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm"
                                />
                            </label>
                        ))}
                        <div className="flex justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => {
                                    updateForm(toForm(user));
                                    setEditing(false);
                                    setActionError("");
                                }}
                                className="inline-flex h-9 items-center gap-2 rounded-md action-secondary px-3 text-sm"
                            >
                                <X className="size-4" />
                                Cancel
                            </button>
                            <button
                                disabled={saving || capability.enabled === undefined}
                                className="inline-flex h-9 items-center gap-2 rounded-md action-primary px-3 text-sm"
                            >
                                {saving ? (
                                    <LoaderCircle className="size-4 animate-spin" />
                                ) : (
                                    <Save className="size-4" />
                                )}
                                Save profile
                            </button>
                        </div>
                    </form>
                ) : (
                    <dl className="divide-y divide-border">
                        {[
                            ["Email", user.email, Mail],
                            ["College", user.college, GraduationCap],
                            ["GitHub", user.github, Link2],
                            ["LinkedIn", user.linkedin, BadgeCheck],
                            [
                                "Skills",
                                user.skills?.length ? user.skills.join(", ") : "Not provided",
                                UserRound,
                            ],
                        ].map(([label, value, Icon]) => (
                            <div key={label} className="flex items-start gap-3 px-5 py-4">
                                <Icon className="mt-0.5 size-4 shrink-0 text-primary" />
                                <div>
                                    <dt className="text-xs text-muted-foreground">{label}</dt>
                                    <dd className="mt-1 break-words text-sm">
                                        {value || "Not provided"}
                                    </dd>
                                </div>
                            </div>
                        ))}
                    </dl>
                )}
            </section>
            {!editing && capability.accountManagement && user.emailVerifiedAt && (
                <section
                    className="card-surface space-y-4 p-5"
                    aria-labelledby="change-email-title"
                >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h2 id="change-email-title" className="font-semibold">
                                Email address
                            </h2>
                            <p className="mt-1 text-sm text-muted-foreground">
                                Changing your email will sign you out of all sessions.
                            </p>
                        </div>
                        {!changingEmail && (
                            <button
                                type="button"
                                onClick={() => setChangingEmail(true)}
                                className="inline-flex h-9 items-center gap-2 rounded-md action-secondary px-3 text-sm"
                            >
                                <Mail className="size-4" /> Change email
                            </button>
                        )}
                    </div>
                    {changingEmail && (
                        <div className="max-w-lg">
                            <AccountVerificationForm
                                key={token}
                                currentEmail={user.email}
                                onClose={() => setChangingEmail(false)}
                            />
                        </div>
                    )}
                </section>
            )}
            <section className="card-surface flex flex-wrap items-center justify-between gap-4 border border-danger/30 p-5">
                <div>
                    <h2 className="font-semibold text-danger">Delete account</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Account deletion is not available yet. Your account and workspace data will
                        not be changed by this button.
                    </p>
                    {deleteNotice && (
                        <p role="status" className="mt-2 text-sm text-muted-foreground">
                            {deleteNotice}
                        </p>
                    )}
                </div>
                <button
                    type="button"
                    onClick={() =>
                        setDeleteNotice(
                            "Account deletion will be available here in a future update."
                        )
                    }
                    className="inline-flex h-9 items-center gap-2 rounded-md border border-danger/40 px-3 text-sm font-medium text-danger transition hover:bg-danger-soft"
                >
                    <Trash2 className="size-4" />
                    Delete account
                </button>
            </section>
            {logoutSection}
        </div>
    );
}

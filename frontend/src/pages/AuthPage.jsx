import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
    ArrowLeft,
    ArrowRight,
    Check,
    Code2,
    Eye,
    EyeOff,
    LockKeyhole,
    Mail,
    Sparkles,
    UserRound,
} from "lucide-react";
import api from "../services/api";
import { useAuth } from "../hooks/useAuth";
import hardware from "../assets/developer-hardware.jpg";

export default function AuthPage({ mode }) {
    const register = mode === "register";
    const navigate = useNavigate();
    const { login } = useAuth();
    const [form, setForm] = useState({ name: "", email: "", password: "", confirmPassword: "" });
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirm, setShowConfirm] = useState(false);
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState(null);
    const set = (event) => {
        setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
        setNotice(null);
    };

    const submit = async (event) => {
        event.preventDefault();
        setNotice(null);
        if (register && form.password !== form.confirmPassword) {
            setNotice({ type: "error", text: "Passwords do not match." });
            return;
        }
        if (register && form.password.length < 6) {
            setNotice({ type: "error", text: "Password must contain at least 6 characters." });
            return;
        }
        setBusy(true);
        try {
            if (register) {
                const { name, email, password } = form;
                const response = await api.post("/auth/register", { name, email, password });
                setNotice({
                    type: "success",
                    text: response.data.message || "Account created. You can sign in now.",
                });
                setForm({ name: "", email: "", password: "", confirmPassword: "" });
            } else {
                const response = await api.post("/auth/login", {
                    email: form.email,
                    password: form.password,
                });
                login(response.data.token);
                navigate("/dashboard");
            }
        } catch (error) {
            setNotice({
                type: "error",
                text:
                    error.response?.data?.message ||
                    (register
                        ? "Registration failed. Please try again."
                        : "Login failed. Please try again."),
            });
        } finally {
            setBusy(false);
        }
    };

    const passwordField = (name, label, visible, toggle, autocomplete) => (
        <div className="space-y-2">
            <label htmlFor={name} className="text-sm font-medium">
                {label}
            </label>
            <div className="relative">
                <input
                    id={name}
                    name={name}
                    type={visible ? "text" : "password"}
                    value={form[name]}
                    onChange={set}
                    autoComplete={autocomplete}
                    required
                    minLength={register ? 6 : undefined}
                    className="h-11 w-full rounded-md border border-input bg-card px-3 pr-11 text-base outline-none focus:ring-2 focus:ring-ring"
                    placeholder={register ? "At least 6 characters" : "Enter your password"}
                />
                <button
                    type="button"
                    onClick={toggle}
                    aria-label={visible ? "Hide password" : "Show password"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                >
                    {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
            </div>
        </div>
    );

    return (
        <div className="public-theme grid min-h-[calc(100vh-4rem)] bg-background text-foreground lg:grid-cols-[minmax(400px,27%)_minmax(0,1fr)]">
            <aside className="relative hidden overflow-hidden bg-ink text-ink-foreground lg:order-2 lg:flex lg:flex-col">
                <img
                    src={hardware}
                    alt="Developer keyboard and circuit board"
                    className="absolute inset-0 size-full object-cover"
                />
                <div className="absolute inset-0 bg-ink/35" />
                <div className="relative flex flex-1 flex-col p-10 xl:p-14">
                    <Link to="/" className="flex items-center gap-2 text-lg font-semibold">
                        <span className="flex size-9 items-center justify-center rounded-md bg-primary text-primary-foreground">
                            <Code2 className="size-5" />
                        </span>
                        DevCollab
                    </Link>
                    <div className="mt-20 max-w-md">
                        <span className="inline-flex items-center gap-2 font-mono text-xs text-brand-accent">
                            <Sparkles className="size-4" />
                            YOUR NEXT GREAT COMMIT
                        </span>
                        <h1 className="mt-5 text-4xl font-semibold leading-tight xl:text-5xl">
                            {register ? (
                                <>
                                    Great code starts
                                    <br />
                                    with a great team.
                                </>
                            ) : (
                                <>
                                    Good to have
                                    <br />
                                    you back.
                                </>
                            )}
                        </h1>
                        <p className="mt-5 max-w-sm text-base leading-7 text-ink-muted">
                            {register
                                ? "A shared space for ideas, thoughtful reviews, and the people who build them."
                                : "Your code. Your team. Your next breakthrough. Pick up right where you left off."}
                        </p>
                        <div className="mt-7 inline-flex items-center gap-3 rounded-md border border-ink-border bg-ink/70 px-4 py-3">
                            <span className="flex size-9 items-center justify-center rounded-md bg-primary text-primary-foreground">
                                <Sparkles className="size-4" />
                            </span>
                            <span>
                                <span className="block text-sm font-medium">
                                    AI insight. Human perspective.
                                </span>
                                <span className="mt-1 block text-xs text-ink-muted">
                                    Better together, on every review.
                                </span>
                            </span>
                        </div>
                    </div>
                    <p className="mt-auto pt-20 font-mono text-xs text-ink-muted">
                        CODE. REVIEW. COLLABORATE.
                    </p>
                </div>
            </aside>
            <div className="order-1 flex min-h-[calc(100vh-4rem)] flex-col">
                <header className="flex h-16 shrink-0 items-center justify-between px-6 sm:px-10">
                    <Link to="/" className="flex items-center gap-2 font-semibold lg:invisible">
                        <span className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
                            <Code2 className="size-4" />
                        </span>
                        DevCollab
                    </Link>
                    <Link
                        to="/"
                        className="ml-auto inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
                    >
                        <ArrowLeft className="size-4" />
                        Back home
                    </Link>
                </header>
                <main className="flex flex-1 items-center justify-center px-5 py-8 sm:px-8 xl:px-12">
                    <div className="w-full max-w-[520px]">
                        <div className="mb-8">
                            <span className="mb-5 flex size-11 items-center justify-center rounded-md bg-primary-soft text-primary">
                                <LockKeyhole className="size-5" />
                            </span>
                            <h2 className="text-3xl font-semibold">
                                {register ? "Create your account" : "Welcome back"}
                                <span className="text-primary">.</span>
                            </h2>
                            <p className="mt-3 text-base text-muted-foreground">
                                {register
                                    ? "Start building better, together."
                                    : "Sign in to your DevCollab workspace."}
                            </p>
                        </div>
                        <form onSubmit={submit} className="space-y-5">
                            {register && (
                                <div className="space-y-2">
                                    <label htmlFor="name" className="text-sm font-medium">
                                        Full name
                                    </label>
                                    <div className="relative">
                                        <UserRound className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                                        <input
                                            id="name"
                                            name="name"
                                            value={form.name}
                                            onChange={set}
                                            autoComplete="name"
                                            required
                                            className="h-11 w-full rounded-md border border-input bg-card pl-10 pr-3 text-base outline-none focus:ring-2 focus:ring-ring"
                                            placeholder="Your full name"
                                        />
                                    </div>
                                </div>
                            )}
                            <div className="space-y-2">
                                <label htmlFor="email" className="text-sm font-medium">
                                    Email address
                                </label>
                                <div className="relative">
                                    <Mail className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                                    <input
                                        id="email"
                                        name="email"
                                        type="email"
                                        value={form.email}
                                        onChange={set}
                                        autoComplete="email"
                                        required
                                        className="h-11 w-full rounded-md border border-input bg-card pl-10 pr-3 text-base outline-none focus:ring-2 focus:ring-ring"
                                        placeholder="you@example.com"
                                    />
                                </div>
                            </div>
                            {passwordField(
                                "password",
                                "Password",
                                showPassword,
                                () => setShowPassword((v) => !v),
                                register ? "new-password" : "current-password"
                            )}
                            {!register && (
                                <div className="-mt-3 flex justify-end">
                                    <button
                                        type="button"
                                        className="text-sm font-medium text-primary hover:underline"
                                    >
                                        Forgot password?
                                    </button>
                                </div>
                            )}
                            {register &&
                                passwordField(
                                    "confirmPassword",
                                    "Confirm password",
                                    showConfirm,
                                    () => setShowConfirm((v) => !v),
                                    "new-password"
                                )}
                            {notice && (
                                <div
                                    role={notice.type === "error" ? "alert" : "status"}
                                    className={`flex items-start gap-2 rounded-md border p-3 text-sm ${notice.type === "error" ? "border-danger/30 bg-danger-soft text-danger" : "border-success/30 bg-success-soft text-success"}`}
                                >
                                    {notice.type === "success" && (
                                        <Check className="mt-0.5 size-4 shrink-0" />
                                    )}
                                    {notice.text}
                                </div>
                            )}
                            <button
                                type="submit"
                                disabled={busy}
                                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-primary text-base font-medium text-primary-foreground hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                                {busy
                                    ? register
                                        ? "Creating account…"
                                        : "Signing in…"
                                    : register
                                      ? "Create account"
                                      : "Sign in"}
                                <ArrowRight className="size-4" />
                            </button>
                        </form>
                        <p className="mt-7 text-center text-sm text-muted-foreground">
                            {register ? "Already have an account?" : "New to DevCollab?"}{" "}
                            <Link
                                to={register ? "/login" : "/register"}
                                className="font-semibold text-primary hover:underline"
                            >
                                {register ? "Sign in" : "Create an account"}
                            </Link>
                        </p>
                    </div>
                </main>
            </div>
        </div>
    );
}

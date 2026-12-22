import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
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
import { useAuthCapability } from "../hooks/useAuthCapability";
import { useAuth } from "../hooks/useAuth";
import { useVerificationFlow } from "../hooks/useVerificationFlow";
import VerificationCode from "../components/VerificationCode";
import AccountVerificationForm from "../components/AccountVerificationForm";
import hardware from "../assets/developer-hardware.jpg";

export default function AuthPage({ mode }) {
    const register = mode === "register";
    const recovery = mode === "recovery";
    const { checking, isAuthenticated, changedEmail } = useAuth();
    const location = useLocation();
    const updatedEmail = register || recovery ? "" : changedEmail;
    const capability = useAuthCapability(!isAuthenticated && !checking);
    const { form, set, step, notice, busy, otp, setOtp, reset, submit, resend, loginRetrySeconds } =
        useVerificationFlow(register, capability.enabled, updatedEmail);
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirm, setShowConfirm] = useState(false);
    const nameInput = useRef(null);
    const capabilityPending = (register || recovery) && capability.enabled === undefined;
    const checkingCode = step?.kind === "otp";
    const completing = step?.kind === "complete";
    useEffect(() => {
        if (completing) nameInput.current?.focus();
    }, [completing]);
    const emailFirst = register && capability.enabled && !step;
    const accountFields = register && (!capability.enabled || completing) && !checkingCode;
    const title = recovery
        ? "Reset your password"
        : checkingCode
          ? "Verify your email"
          : completing
            ? "Finish creating your account"
            : register
              ? "Create your account"
              : "Welcome back";
    const submitLabel =
        busy === "resend"
            ? "Verify email"
            : busy === "verify"
              ? "Verifying…"
              : busy === "send"
                ? "Sending code…"
                : busy === "create"
                  ? "Creating account…"
                  : busy === "login"
                    ? "Signing in…"
                    : checkingCode
                      ? "Verify email"
                      : emailFirst
                        ? "Send verification code"
                        : register
                          ? "Create account"
                          : "Sign in";
    const completionMessage = location.state?.passwordResetSuccess
        ? "Password reset. Sign in with your new password."
        : updatedEmail
          ? "Email changed. Sign in with your new email address."
          : location.state?.registrationSuccess
            ? "Account created. You can sign in now."
            : "";
    const message =
        notice ||
        (!register && completionMessage ? { type: "success", text: completionMessage } : null);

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

    if (isAuthenticated) return <Navigate to="/dashboard" replace />;
    if (checking)
        return (
            <p role="status" className="p-6 text-sm">
                Checking your session…
            </p>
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
                                {title}
                                <span className="text-primary">.</span>
                            </h2>
                            <p className="mt-3 text-base text-muted-foreground">
                                {recovery
                                    ? "Get a verification code to reset your DevCollab password."
                                    : checkingCode
                                      ? "Enter the code sent to your email."
                                      : emailFirst
                                        ? "Enter your email to get a verification code."
                                        : completing
                                          ? "Set your name and password."
                                          : register
                                            ? "Start building better, together."
                                            : "Sign in to your DevCollab workspace."}
                            </p>
                        </div>
                        {capabilityPending ? (
                            <div className="space-y-3">
                                <p
                                    role={capability.error ? "alert" : "status"}
                                    className="text-sm text-muted-foreground"
                                >
                                    {capability.error
                                        ? register
                                            ? "Registration options could not be loaded."
                                            : "Password recovery settings could not be loaded."
                                        : register
                                          ? "Loading registration options…"
                                          : "Loading password recovery settings…"}
                                </p>
                                {capability.error && (
                                    <button
                                        type="button"
                                        className="text-sm font-medium text-primary hover:underline"
                                        onClick={capability.retry}
                                    >
                                        Try again
                                    </button>
                                )}
                            </div>
                        ) : recovery ? (
                            capability.accountManagement ? (
                                <AccountVerificationForm />
                            ) : (
                                <p role="status" className="text-sm text-muted-foreground">
                                    Password recovery is currently unavailable.{" "}
                                    <Link
                                        to="/login"
                                        className="font-semibold text-primary hover:underline"
                                    >
                                        Return to sign in
                                    </Link>
                                </p>
                            )
                        ) : (
                            <form onSubmit={submit} aria-busy={Boolean(busy)} className="space-y-5">
                                {checkingCode && (
                                    <VerificationCode
                                        key={step.id}
                                        challenge={step}
                                        email={form.email}
                                        value={otp}
                                        onChange={setOtp}
                                        busy={busy}
                                        resend={resend}
                                        cancel={() => {
                                            reset();
                                            setShowPassword(false);
                                            setShowConfirm(false);
                                        }}
                                        cancelLabel={
                                            register ? "Change email" : "Return to sign in"
                                        }
                                    />
                                )}
                                {accountFields && (
                                    <div className="space-y-2">
                                        <label htmlFor="name" className="text-sm font-medium">
                                            Full name
                                        </label>
                                        <div className="relative">
                                            <UserRound className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                                            <input
                                                id="name"
                                                ref={nameInput}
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
                                {!checkingCode && (
                                    <div className="space-y-2">
                                        <label htmlFor="email" className="text-sm font-medium">
                                            {completing
                                                ? "Verified email address"
                                                : "Email address"}
                                        </label>
                                        <div className="relative">
                                            <Mail className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                                            <input
                                                id="email"
                                                name="email"
                                                type="email"
                                                value={form.email}
                                                readOnly={completing}
                                                onChange={set}
                                                autoComplete="email"
                                                required
                                                className="h-11 w-full rounded-md border border-input bg-card pl-10 pr-3 text-base outline-none focus:ring-2 focus:ring-ring"
                                                placeholder="you@example.com"
                                            />
                                        </div>
                                    </div>
                                )}
                                {!checkingCode &&
                                    !emailFirst &&
                                    passwordField(
                                        "password",
                                        "Password",
                                        showPassword,
                                        () => setShowPassword((v) => !v),
                                        register ? "new-password" : "current-password"
                                    )}
                                {!register && !checkingCode && capability.accountManagement && (
                                    <div className="-mt-3 flex justify-end">
                                        <Link
                                            to="/forgot-password"
                                            className="text-sm font-medium text-primary hover:underline"
                                        >
                                            Forgot password?
                                        </Link>
                                    </div>
                                )}
                                {accountFields &&
                                    passwordField(
                                        "confirmPassword",
                                        "Confirm password",
                                        showConfirm,
                                        () => setShowConfirm((v) => !v),
                                        "new-password"
                                    )}
                                {message && (
                                    <div
                                        role={message.type === "error" ? "alert" : "status"}
                                        className={`flex items-start gap-2 rounded-md border p-3 text-sm ${message.type === "error" ? "border-danger/30 bg-danger-soft text-danger" : "border-success/30 bg-success-soft text-success"}`}
                                    >
                                        {message.type === "success" && (
                                            <Check className="mt-0.5 size-4 shrink-0" />
                                        )}
                                        {message.text}
                                    </div>
                                )}
                                <button
                                    type="submit"
                                    disabled={
                                        (!register && !checkingCode && loginRetrySeconds > 0) ||
                                        Boolean(busy) ||
                                        (checkingCode &&
                                            (otp.length !== 6 || step.verificationBlocked))
                                    }
                                    className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-primary text-base font-medium text-primary-foreground hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                    {!register && !checkingCode && loginRetrySeconds > 0
                                        ? "Try again in " + loginRetrySeconds + "s"
                                        : submitLabel}
                                    <ArrowRight className="size-4" />
                                </button>
                                {register && notice?.type === "error" && !step && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            reset();
                                            capability.retry();
                                        }}
                                        className="text-sm font-medium text-primary hover:underline"
                                    >
                                        Reload registration options
                                    </button>
                                )}
                                {completing && (
                                    <button
                                        type="button"
                                        onClick={() => reset()}
                                        className="text-sm font-medium text-primary hover:underline"
                                    >
                                        Change email
                                    </button>
                                )}
                            </form>
                        )}
                        {!recovery && (
                            <p className="mt-7 text-center text-sm text-muted-foreground">
                                {register ? "Already have an account?" : "New to DevCollab?"}{" "}
                                <Link
                                    to={register ? "/login" : "/register"}
                                    className="font-semibold text-primary hover:underline"
                                >
                                    {register ? "Sign in" : "Create an account"}
                                </Link>
                            </p>
                        )}
                    </div>
                </main>
            </div>
        </div>
    );
}

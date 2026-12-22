import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useIsPresent } from "motion/react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { submitAuth, submitEmailChange } from "../services/authApi";
import {
    isEmail,
    newPasswordError,
    normalizeEmail,
    remainingSeconds,
    retryAfterDeadline,
    verifiedRecovery,
    verifyChallengeResponse,
} from "../utils/verification";
import VerificationCode from "./VerificationCode";

const inputClass =
    "h-11 w-full rounded-md border border-input bg-card px-3 text-base outline-none focus:ring-2 focus:ring-ring";
const linkClass = "text-sm font-medium text-primary hover:underline";
const recoveryMessage = "If an eligible account exists, a verification code will be sent.";
const emptyPasswords = { password: "", confirmPassword: "", currentPassword: "" };

function PasswordField({ label, value, onChange, autocomplete }) {
    const id = useId();
    const [visible, setVisible] = useState(false);
    return (
        <div className="space-y-2">
            <label htmlFor={id} className="text-sm font-medium">
                {label}
            </label>
            <div className="relative">
                <input
                    id={id}
                    type={visible ? "text" : "password"}
                    className={inputClass + " pr-11"}
                    value={value}
                    onChange={(event) => onChange(event.target.value)}
                    autoComplete={autocomplete}
                    required
                />
                <button
                    type="button"
                    onClick={() => setVisible((current) => !current)}
                    aria-label={(visible ? "Hide " : "Show ") + label.toLowerCase()}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                >
                    {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
            </div>
        </div>
    );
}

export default function AccountVerificationForm({ currentEmail, onClose }) {
    const changingEmail = Boolean(currentEmail);
    const present = useIsPresent();
    const navigate = useNavigate();
    const { completeEmailChange, deferSessionRejection } = useAuth();
    const request = useRef(null);
    const [email, setEmail] = useState("");
    const [passwords, setPasswords] = useState(emptyPasswords);
    const [challenge, setChallenge] = useState(null);
    const [otp, setOtp] = useState("");
    const [recovery, setRecovery] = useState(null);
    const [busy, setBusy] = useState("");
    const [error, setError] = useState("");
    const [retryAt, setRetryAt] = useState(0);
    const [now, setNow] = useState(Date.now);
    const needsClock = Boolean(challenge || recovery || retryAt > now);

    useLayoutEffect(() => {
        if (!present) request.current?.abort();
        return () => request.current?.abort();
    }, [present]);

    useEffect(() => {
        if (!needsClock) return;
        const timer = setInterval(() => setNow(Date.now()), 250);
        return () => clearInterval(timer);
    }, [needsClock]);

    useEffect(() => {
        if (!recovery || busy) return;
        const timer = setTimeout(
            () => {
                setRecovery(null);
                setChallenge(null);
                setPasswords(emptyPasswords);
                setError("The reset authorization expired. Request a new code.");
            },
            Math.max(0, recovery.expiresAt - Date.now())
        );
        return () => clearTimeout(timer);
    }, [recovery, busy]);

    const restart = () => {
        request.current?.abort();
        request.current = null;
        setChallenge(null);
        setRecovery(null);
        setOtp("");
        setPasswords(emptyPasswords);
        setError("");
        setRetryAt(0);
        setBusy("");
    };

    const run = async (action, submit, accept) => {
        if (!present || request.current) return;
        const controller = new AbortController();
        request.current = controller;
        const releaseSession =
            changingEmail && action === "verify" ? deferSessionRejection() : null;
        if (releaseSession)
            controller.signal.addEventListener("abort", releaseSession, { once: true });
        const current = () => request.current === controller && !controller.signal.aborted;
        setBusy(action);
        setError("");
        try {
            const response = await submit(controller.signal);
            if (current()) accept(response);
        } catch (failure) {
            if (!current()) return;
            const { status, data, headers } = failure.response || {};
            if (status === 429) {
                const time = Date.now();
                const deadline = retryAfterDeadline(headers?.["retry-after"], time);
                setNow(time);
                if (action === "resend" && deadline) {
                    setChallenge({ ...challenge, resendAvailableAt: deadline });
                } else if (deadline) {
                    setRetryAt(deadline);
                }
                setError("Too many attempts. Wait before trying again.");
            } else if (status === 404) {
                setError("This account feature is currently unavailable.");
            } else if (action === "verify" && status === 400) {
                setError("That code could not be verified. Check the code or request a new one.");
                setOtp("");
            } else if (action === "reset" && status === 400) {
                setError(
                    "This reset request could not be completed. Request a new code if it expired."
                );
            } else {
                setError(data?.message || "The request could not be completed. Try again.");
            }
        } finally {
            releaseSession?.();
            if (current()) {
                request.current = null;
                setBusy("");
            }
        }
    };

    const resend = () => {
        const body = { verificationId: challenge.id };
        run(
            "resend",
            (signal) =>
                changingEmail
                    ? submitEmailChange("resend", body, signal)
                    : submitAuth("/password-reset/resend", body, signal),
            (response) => {
                setChallenge(verifyChallengeResponse(response, challenge.id));
                setOtp("");
            }
        );
    };

    const submit = (event) => {
        event.preventDefault();
        if (request.current || remainingSeconds(retryAt, Date.now())) return;
        if (recovery) {
            if (Date.now() >= recovery.expiresAt) return;
            const message = newPasswordError(passwords);
            if (message) return setError(message);
            const { password, confirmPassword } = passwords;
            run(
                "reset",
                (signal) =>
                    submitAuth(
                        "/reset-password",
                        { resetCredential: recovery.credential, password, confirmPassword },
                        signal
                    ),
                () => {
                    restart();
                    navigate("/login", { replace: true, state: { passwordResetSuccess: true } });
                }
            );
            return;
        }
        if (challenge) {
            if (Date.now() >= challenge.otpExpiresAt || otp.length !== 6) return;
            const body = { verificationId: challenge.id, otp };
            run(
                "verify",
                (signal) =>
                    changingEmail
                        ? submitEmailChange("confirm", body, signal)
                        : submitAuth("/password-reset/verify", body, signal),
                (response) => {
                    if (changingEmail) {
                        const changedEmail = response.data?.email;
                        if (typeof changedEmail !== "string" || !isEmail(changedEmail))
                            throw new Error("Invalid email change response");
                        completeEmailChange(changedEmail);
                        restart();
                    } else {
                        setRecovery(verifiedRecovery(response));
                        setChallenge(null);
                        setOtp("");
                    }
                }
            );
            return;
        }

        const normalized = normalizeEmail(email);
        if (!isEmail(normalized)) return setError("Enter a valid email address.");
        if (changingEmail && normalized === currentEmail)
            return setError("Enter a different email address.");
        const { currentPassword } = passwords;
        setPasswords(emptyPasswords);
        setEmail(normalized);
        run(
            "send",
            (signal) =>
                changingEmail
                    ? submitEmailChange(
                          "request",
                          { newEmail: normalized, currentPassword },
                          signal
                      )
                    : submitAuth("/forgot-password", { email: normalized }, signal),
            (response) => setChallenge(verifyChallengeResponse(response))
        );
    };

    const retrySeconds = remainingSeconds(retryAt, now);
    const setPassword = (field) => (value) =>
        setPasswords((current) => ({ ...current, [field]: value }));
    return (
        <form onSubmit={submit} aria-busy={Boolean(busy)} className="space-y-4">
            {challenge ? (
                <>
                    {!changingEmail && (
                        <p role="status" className="text-sm text-muted-foreground">
                            {recoveryMessage}
                        </p>
                    )}
                    <VerificationCode
                        challenge={challenge}
                        email={email}
                        value={otp}
                        onChange={setOtp}
                        busy={busy}
                        resend={resend}
                        cancel={restart}
                        cancelLabel="Start again"
                    />
                </>
            ) : recovery ? (
                <>
                    <PasswordField
                        label="New password"
                        value={passwords.password}
                        onChange={setPassword("password")}
                        autocomplete="new-password"
                    />
                    <PasswordField
                        label="Confirm password"
                        value={passwords.confirmPassword}
                        onChange={setPassword("confirmPassword")}
                        autocomplete="new-password"
                    />
                </>
            ) : (
                <>
                    {changingEmail && (
                        <p className="break-words text-sm text-muted-foreground">
                            Current verified email <strong>{currentEmail}</strong>
                        </p>
                    )}
                    <label className="block space-y-2 text-sm font-medium">
                        <span>
                            {changingEmail ? "New email address" : "Registered email address"}
                        </span>
                        <input
                            type="email"
                            value={email}
                            onChange={(event) => setEmail(event.target.value)}
                            autoComplete="email"
                            readOnly={Boolean(busy)}
                            required
                            maxLength={254}
                            className={inputClass}
                        />
                    </label>
                    {changingEmail && (
                        <PasswordField
                            label="Current password"
                            value={passwords.currentPassword}
                            onChange={setPassword("currentPassword")}
                            autocomplete="current-password"
                        />
                    )}
                </>
            )}
            {error && (
                <p
                    role="alert"
                    className="rounded-md border border-danger/30 bg-danger-soft p-3 text-sm text-danger"
                >
                    {error}
                </p>
            )}
            <button
                type="submit"
                disabled={Boolean(
                    busy ||
                    retrySeconds ||
                    (challenge && (otp.length !== 6 || now >= challenge.otpExpiresAt))
                )}
                className="inline-flex h-11 w-full items-center justify-center rounded-md bg-primary px-3 font-medium text-primary-foreground disabled:opacity-60"
            >
                {busy
                    ? "Working…"
                    : retrySeconds
                      ? "Try again in " + retrySeconds + "s"
                      : recovery
                        ? "Reset password"
                        : challenge
                          ? changingEmail
                              ? "Confirm email change"
                              : "Verify code"
                          : "Send verification code"}
            </button>
            {recovery && (
                <button type="button" className={linkClass + " mr-4"} onClick={restart}>
                    Start again
                </button>
            )}
            {changingEmail ? (
                <button
                    type="button"
                    className={linkClass}
                    onClick={() => {
                        restart();
                        onClose();
                    }}
                >
                    Cancel email change
                </button>
            ) : (
                <Link to="/login" className={linkClass}>
                    Return to sign in
                </Link>
            )}
        </form>
    );
}

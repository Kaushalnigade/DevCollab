import { useEffect, useRef, useState } from "react";
import { otpDigits, remainingSeconds } from "../utils/verification";

export default function VerificationCode({
    challenge,
    email,
    value,
    onChange,
    busy,
    resend,
    cancel,
    cancelLabel,
}) {
    const [now, setNow] = useState(Date.now);
    const input = useRef(null);
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 250);
        return () => clearInterval(timer);
    }, []);
    useEffect(() => {
        input.current?.focus();
    }, [challenge.otpExpiresAt]);

    const cooldown = remainingSeconds(challenge.resendAvailableAt, now);
    const expiredCode = now >= challenge.otpExpiresAt;
    const expiredSession = now >= challenge.expiresAt;

    return (
        <div className="space-y-3">
            <p className="break-words text-sm font-medium">{email}</p>
            <div className="space-y-2">
                <label htmlFor="verification-code" className="text-sm font-medium">
                    Verification code
                </label>
                <input
                    ref={input}
                    id="verification-code"
                    name="otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    aria-describedby="verification-code-help"
                    value={value}
                    onChange={(event) => onChange(otpDigits(event.target.value))}
                    onPaste={(event) => {
                        event.preventDefault();
                        onChange(otpDigits(event.clipboardData.getData("text")));
                    }}
                    maxLength={6}
                    pattern="[0-9]{6}"
                    required
                    readOnly={Boolean(busy)}
                    className="h-11 w-full rounded-md border border-input bg-card px-3 font-mono text-base tracking-widest outline-none focus:ring-2 focus:ring-ring"
                />
                <p id="verification-code-help" className="text-sm text-muted-foreground">
                    {expiredSession
                        ? "This verification session expired. Start again."
                        : expiredCode
                          ? "This code expired. Request a new code."
                          : "Use the six-digit code from your email."}
                </p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                    type="button"
                    onClick={resend}
                    disabled={Boolean(
                        busy ||
                        cooldown ||
                        expiredSession ||
                        challenge.resendBlocked ||
                        challenge.verificationBlocked
                    )}
                    className="text-sm font-medium text-primary hover:underline disabled:opacity-60"
                >
                    {busy === "resend"
                        ? "Sending code…"
                        : cooldown
                          ? `Resend in ${cooldown}s`
                          : "Resend code"}
                </button>
                <button
                    type="button"
                    onClick={cancel}
                    className="text-sm font-medium text-primary hover:underline"
                >
                    {cancelLabel}
                </button>
            </div>
        </div>
    );
}

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useIsPresent } from "motion/react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "./useAuth";
import { fetchAuthCapabilities, submitAuth } from "../services/authApi";
import {
    isEmail,
    normalizeEmail,
    verifyChallengeResponse,
    verifiedRegistration,
    registrationError,
    retryAfterDeadline,
    remainingSeconds,
} from "../utils/verification";

export const emptyAuthForm = { name: "", email: "", password: "", confirmPassword: "" };

export function useVerificationFlow(register, enabled, initialEmail = "") {
    const { login, logout } = useAuth();
    const navigate = useNavigate();
    const present = useIsPresent();
    const request = useRef(null);
    const [step, setStep] = useState(null);
    const [form, setForm] = useState(() => ({ ...emptyAuthForm, email: initialEmail }));
    const [otp, setOtp] = useState("");
    const [busy, setBusy] = useState("");
    const [loginRetryAt, setLoginRetryAt] = useState(null);
    const [loginRetrySeconds, setLoginRetrySeconds] = useState(0);
    const [notice, setNotice] = useState(null);
    const show = (text, type = "error") => setNotice({ text, type });

    useEffect(() => {
        if (!loginRetryAt) return;
        const timer = setInterval(() => {
            const seconds = remainingSeconds(loginRetryAt, Date.now());
            setLoginRetrySeconds(seconds);
            if (!seconds) clearInterval(timer);
        }, 250);
        return () => clearInterval(timer);
    }, [loginRetryAt]);

    useLayoutEffect(() => {
        if (!present) request.current?.abort();
        return () => request.current?.abort();
    }, [present]);

    const reset = useCallback((message, keepEmail = true) => {
        request.current?.abort();
        request.current = null;
        setStep(null);
        setBusy("");
        setOtp("");
        setForm((current) => ({ ...emptyAuthForm, email: keepEmail ? current.email : "" }));
        setNotice(message ? { type: "error", text: message } : null);
    }, []);

    useEffect(() => {
        if (!step || busy) return;
        const timeout = setTimeout(
            () => {
                reset(
                    step.kind === "otp"
                        ? "Your verification session expired. Start again."
                        : "Registration verification expired. Start again."
                );
            },
            Math.max(0, step.expiresAt - Date.now())
        );
        return () => clearTimeout(timeout);
    }, [step, busy, reset]);

    const set = (event) => {
        const { name, value } = event.target;
        setForm((current) => ({ ...current, [name]: value }));
        setNotice(null);
    };

    const run = async (action, operation, handleFailure) => {
        if (!present || request.current) return;
        const controller = new AbortController();
        request.current = controller;
        setBusy(action);
        setNotice(null);
        const current = () => request.current === controller && !controller.signal.aborted;
        try {
            const response = await operation(controller.signal);
            if (current()) return response;
        } catch (error) {
            if (current()) handleFailure(error);
        } finally {
            if (current()) {
                request.current = null;
                setBusy("");
            }
        }
    };

    const fail = (error, action) => {
        const status = error.response?.status;
        if (error.code === "AUTH_CAPABILITY_CHANGED") {
            reset("Registration settings changed. Reload registration options and try again.");
        } else if (status === 404 && step) {
            reset("Verification settings changed. Start again.");
        } else if (status === 409) show("An account already uses this email. Sign in instead.");
        else if (status === 429) {
            const now = Date.now();
            const retryAt = retryAfterDeadline(error.response?.headers?.["retry-after"], now);
            if (action === "login") {
                if (retryAt) {
                    setLoginRetryAt(retryAt);
                    setLoginRetrySeconds(remainingSeconds(retryAt, now));
                }
                show("Too many sign-in attempts. Please try again later.");
                return;
            }
            const cooldown =
                error.response?.data?.message === "Please wait before requesting another code.";
            if (action === "resend") {
                setStep(
                    (current) =>
                        current && {
                            ...current,
                            resendAvailableAt:
                                retryAt || (cooldown ? now + 1000 : current.resendAvailableAt),
                            resendBlocked: !retryAt && !cooldown,
                        }
                );
            }
            if (action === "verify" && !retryAt) {
                setStep((current) => current && { ...current, verificationBlocked: true });
            }
            show(
                cooldown || retryAt
                    ? "Please wait before trying again."
                    : "The verification limit was reached. Try again later."
            );
        } else if (status === 503)
            show("Verification is temporarily unavailable. Please try again later.");
        else if (status === 400 && action === "complete")
            reset("Your registration credential is no longer valid. Verify your email again.");
        else if (status === 400 && action === "verify")
            show(
                "This code is incorrect or no longer valid. Try your latest code or restart verification."
            );
        else if (status === 400 && action === "resend")
            reset("This verification session is no longer usable. Start again.");
        else if (status === 400 && action === "login") show("Invalid Email or Password");
        else if (status === 400)
            show(
                "Registration could not start. Check your details or reload registration options."
            );
        else show("Could not complete the request. Check your connection and try again.");
    };

    const startRegistration = async (payload, signal) => {
        if ((await fetchAuthCapabilities(signal)) !== enabled) {
            const error = new Error("Registration settings changed.");
            error.code = "AUTH_CAPABILITY_CHANGED";
            throw error;
        }
        return submitAuth("/register", payload, signal);
    };

    const authenticate = (response) => {
        if (response.status !== 200 || !login(response.data?.token)) {
            show("The server returned an unexpected sign-in response. Please start again.");
            return;
        }
        reset(null, false);
        navigate("/dashboard", { replace: true });
    };

    const submit = async (event) => {
        event.preventDefault();
        if (request.current || (register && enabled === undefined)) return;
        if (!register && !step && loginRetryAt > Date.now()) return;
        const email = normalizeEmail(form.email);
        if (!step && !isEmail(email)) return show("Enter a valid email address.");

        if (step?.kind === "otp") {
            if (step.verificationBlocked) return;
            const now = Date.now();
            if (step.expiresAt <= now)
                return reset("Your verification session expired. Start again.");
            if (step.otpExpiresAt <= now) return show("This code expired. Request a new code.");
            if (!/^\d{6}$/.test(otp)) return show("Enter the six-digit code.");
            const response = await run(
                "verify",
                (signal) =>
                    submitAuth("/verification/confirm", { verificationId: step.id, otp }, signal),
                (error) => fail(error, "verify")
            );
            if (!response) return;
            if (!register) return authenticate(response);
            try {
                setStep({ kind: "complete", ...verifiedRegistration(response) });
                setOtp("");
            } catch {
                reset("The server returned an unexpected verification response. Start again.");
            }
            return;
        }

        if (register && (enabled === false || step?.kind === "complete")) {
            const validation = registrationError(form);
            if (validation) return show(validation);
            if (step && step.expiresAt <= Date.now())
                return reset("Registration verification expired. Start again.");
            const payload = { name: form.name.trim(), password: form.password };
            const complete = step?.kind === "complete";
            if (complete) {
                payload.registrationCredential = step.credential;
                payload.confirmPassword = form.confirmPassword;
            } else payload.email = email;
            setForm((current) => ({ ...current, password: "", confirmPassword: "" }));
            const response = await run(
                "create",
                (signal) =>
                    complete
                        ? submitAuth("/register/complete", payload, signal)
                        : startRegistration(payload, signal),
                (error) => fail(error, complete ? "complete" : "register")
            );
            if (!response) return;
            if (response.status !== 201 || !response.data?.user) {
                return reset(
                    "Registration settings changed. Reload registration options and try again."
                );
            }
            reset(null, false);
            if (complete)
                navigate("/login", { replace: true, state: { registrationSuccess: true } });
            else show("Account created. You can sign in now.", "success");
            return;
        }

        const payload = register ? { email } : { email, password: form.password };
        if (!register) setForm((current) => ({ ...current, password: "" }));
        const response = await run(
            register ? "send" : "login",
            (signal) =>
                register
                    ? startRegistration(payload, signal)
                    : submitAuth("/login", payload, signal),
            (error) => fail(error, register ? "register" : "login")
        );
        if (!response) return;
        if (!register && response.status === 200) return authenticate(response);
        try {
            const challenge = verifyChallengeResponse(response);
            logout();
            setForm({ ...emptyAuthForm, email });
            setStep({ kind: "otp", ...challenge });
        } catch {
            reset(
                "The server returned an unexpected verification response. Reload registration options or try signing in again."
            );
        }
    };

    const resend = async () => {
        const now = Date.now();
        if (
            step?.kind !== "otp" ||
            step.verificationBlocked ||
            step.resendBlocked ||
            step.resendAvailableAt > now ||
            step.expiresAt <= now
        )
            return;
        const response = await run(
            "resend",
            (signal) => submitAuth("/verification/resend", { verificationId: step.id }, signal),
            (error) => fail(error, "resend")
        );
        if (!response) return;
        try {
            setStep({ kind: "otp", ...verifyChallengeResponse(response, step.id) });
            setOtp("");
            show("A new code was sent.", "success");
        } catch {
            reset("The server returned an unexpected resend response. Start again.");
        }
    };

    return { form, set, step, notice, busy, otp, setOtp, reset, submit, resend, loginRetrySeconds };
}

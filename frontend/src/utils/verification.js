export const normalizeEmail = (value) => value.trim().toLowerCase();
export const isEmail = (value) =>
    value.length <= 254 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value);
export const otpDigits = (value) => value.replace(/\D/g, "").slice(0, 6);

export function verifyChallengeResponse({ status, data }, expectedId) {
    if (
        status !== 202 ||
        data?.verificationRequired !== true ||
        !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(data.verificationId || "") ||
        (expectedId && data.verificationId !== expectedId)
    ) {
        throw new Error("Unexpected verification response");
    }
    const expiresAt = Date.parse(data.expiresAt);
    const otpExpiresAt = Date.parse(data.otpExpiresAt);
    const resendAvailableAt = Date.parse(data.resendAvailableAt);
    if (
        ![expiresAt, otpExpiresAt, resendAvailableAt].every(Number.isFinite) ||
        otpExpiresAt > expiresAt
    ) {
        throw new Error("Invalid verification timing");
    }
    return { id: data.verificationId, expiresAt, otpExpiresAt, resendAvailableAt };
}

export function verifiedRegistration({ status, data }) {
    const expiresAt = Date.parse(data?.expiresAt);
    if (
        status !== 200 ||
        !/^[A-Za-z0-9_-]{43}$/.test(data?.registrationCredential || "") ||
        !Number.isFinite(expiresAt) ||
        expiresAt <= Date.now()
    ) {
        throw new Error("Invalid registration response");
    }
    return { credential: data.registrationCredential, expiresAt };
}

export function verifiedRecovery(response, now = Date.now()) {
    const { status, data } = response;
    const expiresAt = Date.parse(data?.expiresAt);
    if (
        status !== 200 ||
        typeof data?.resetCredential !== "string" ||
        !/^[A-Za-z0-9_-]{43}$/.test(data.resetCredential) ||
        !Number.isFinite(expiresAt) ||
        expiresAt <= now
    ) {
        throw new Error("Invalid password reset response");
    }
    return { credential: data.resetCredential, expiresAt };
}

export function registrationError({ name, password, confirmPassword }) {
    if (!name.trim()) return "Enter your full name.";
    return newPasswordError({ password, confirmPassword });
}

export function newPasswordError({ password, confirmPassword }) {
    if (password.length < 6 || !/\S/.test(password))
        return "Enter at least 6 characters, including a non-space character.";
    if (password !== confirmPassword) return "Passwords do not match.";
    if (new TextEncoder().encode(password).length > 72)
        return "Password must be 72 bytes or fewer.";
    return "";
}

export function remainingSeconds(deadline, now) {
    return Math.max(0, Math.ceil((deadline - now) / 1000));
}

export function retryAfterDeadline(value, now) {
    if (!value) return null;
    const delay = Number(value);
    const deadline = Number.isFinite(delay) ? now + delay * 1000 : Date.parse(value);
    return Number.isFinite(deadline) && deadline > now ? deadline : null;
}

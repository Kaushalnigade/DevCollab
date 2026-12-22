const { normalizeEmail } = require("../services/otpSecurity");

const hasOnly = (body, allowed) =>
    body !== null &&
    typeof body === "object" &&
    !Array.isArray(body) &&
    Object.keys(body).every((key) => allowed.includes(key));

const newPasswordError = (password) => {
    if (typeof password !== "string" || password.length < 6) {
        return "Password must contain at least 6 characters.";
    }
    if (!/\S/.test(password)) return "Password cannot contain only whitespace.";
    if (Buffer.byteLength(password) > 72) return "Password must be 72 bytes or fewer.";
    return "";
};

// Legacy registrations used a broader format. Retain login for those stored addresses.
const legacyEmail = (value) => {
    if (typeof value !== "string" || value.length > 320 || /[\x00-\x1f\x7f]/.test(value))
        return null;
    const email = value.trim().toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
};

module.exports = { hasOnly, newPasswordError, legacyEmail, normalizeEmail };

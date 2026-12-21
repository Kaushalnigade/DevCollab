const crypto = require("crypto");
const net = require("net");

const normalizeEmail = (value) => {
    if (typeof value !== "string" || /[\r\n]/.test(value)) return null;
    const email = value.trim().toLowerCase();
    const parts = email.split("@");
    if (email.length > 254 || parts.length !== 2) return null;
    const [local, domain] = parts;
    const labels = domain.split(".");
    if (
        !local ||
        local.length > 64 ||
        !/^[a-z0-9.!#$%&'*+/=?^_{|}~-]+$/.test(local) ||
        local.startsWith(".") ||
        local.endsWith(".") ||
        local.includes("..") ||
        labels.length < 2 ||
        labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))
    )
        return null;
    return email;
};

const generateOtp = (randomInt = crypto.randomInt) =>
    String(randomInt(0, 1_000_000)).padStart(6, "0");

const isOtp = (value) => typeof value === "string" && /^\d{6}$/.test(value);

const hmac = (secret, parts) =>
    crypto.createHmac("sha256", secret).update(JSON.stringify(parts)).digest("hex");

const otpDigest = (secret, sessionId, purpose, otp) =>
    hmac(secret, ["otp", sessionId, purpose, otp]);

const matchesDigest = (actual, expected) => {
    if (
        typeof actual !== "string" ||
        typeof expected !== "string" ||
        !/^[a-f0-9]{64}$/.test(actual) ||
        !/^[a-f0-9]{64}$/.test(expected)
    )
        return false;
    return crypto.timingSafeEqual(Buffer.from(actual, "hex"), Buffer.from(expected, "hex"));
};

const generateCredential = () => crypto.randomBytes(32).toString("base64url");
const credentialDigest = (credential) =>
    crypto.createHash("sha256").update(credential).digest("hex");

const isCredential = (value) => typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
const normalizeIp = (value) => {
    if (typeof value !== "string" || value.includes("%")) return null;
    const version = net.isIP(value);
    if (version === 4) return value;
    if (version !== 6) return null;
    // URL canonicalizes equivalent IPv6 spellings before rate-limit key creation.
    const address = new URL("http://[" + value + "]").hostname.slice(1, -1);
    const mapped = address.match(/^::ffff:([a-f0-9]{1,4}):([a-f0-9]{1,4})$/);
    if (!mapped) return address;
    const high = parseInt(mapped[1], 16);
    const low = parseInt(mapped[2], 16);
    return [high >> 8, high & 255, low >> 8, low & 255].join(".");
};

module.exports = {
    normalizeEmail,
    generateOtp,
    isOtp,
    otpDigest,
    matchesDigest,
    generateCredential,
    credentialDigest,
    isCredential,
    normalizeIp,
    hmac,
};

const bcrypt = require("bcryptjs");
const User = require("../models/User");
const { createLoginLimiter } = require("../services/loginRateLimit");
const { normalizeIp } = require("../services/otpSecurity");
const { hasOnly, legacyEmail } = require("../utils/authInput");

const limitLogin = createLoginLimiter();
// A fixed synthetic hash keeps unknown-account responses on the bcrypt path.
const dummyHash = bcrypt.hashSync("devcollab-timing-fixture", 10);
const invalid = (res) => res.status(400).json({ message: "Invalid Email or Password" });

async function authenticateLogin(req, res, next) {
    const { email, password } = req.body || {};
    const normalized =
        hasOnly(req.body, ["email", "password"]) &&
        typeof password === "string" &&
        password.length > 0
            ? legacyEmail(email)
            : null;
    try {
        const ip = normalizeIp(req.ip);
        if (!ip) return res.status(503).json({ message: "Login temporarily unavailable." });
        const ticket = await (req.app.locals.loginLimiter || limitLogin)({ ip, email: normalized });
        if (ticket.retryAfter) {
            return res
                .set("Retry-After", String(ticket.retryAfter))
                .status(429)
                .json({ message: "Too many login attempts. Please try again later." });
        }
        if (!normalized) return invalid(res);
        const user = await User.findOne({ email: normalized }).select("+password");
        const matched = await bcrypt.compare(password, user?.password || dummyHash);
        if (!user || !matched) return invalid(res);
        await ticket.releaseAccount();
        req.loginUser = user;
        return next();
    } catch {
        console.error("Login failed.");
        return res.status(500).json({ message: "Login failed. Please try again." });
    }
}

module.exports = { authenticateLogin };

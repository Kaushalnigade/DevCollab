const { createHmac } = require("node:crypto");
const LoginRateLimit = require("../models/LoginRateLimit");
const { integer } = require("../config/security");
const { getJwtSecret } = require("./authTokens");

function readLoginLimits(env = process.env) {
    return {
        windowMs: integer(env, "LOGIN_WINDOW_MINUTES", 15, 1, 60) * 60000,
        account: integer(env, "LOGIN_MAX_ACCOUNT_FAILURES", 5, 1, 50),
        ip: integer(env, "LOGIN_MAX_IP_ATTEMPTS", 30, 1, 1000),
        global: integer(env, "LOGIN_MAX_GLOBAL_ATTEMPTS", 10000, 1, 1000000),
    };
}

function createLoginLimiter({
    now = Date.now,
    collection = LoginRateLimit.collection,
    configuration = readLoginLimits,
} = {}) {
    const reserve = async (id, maximum, expiresAt) => {
        const filter = { _id: id, count: { $lt: maximum } };
        const update = { $inc: { count: 1 }, $setOnInsert: { expiresAt } };
        try {
            const result = await collection.updateOne(filter, update, { upsert: true });
            return result.modifiedCount === 1 || result.upsertedCount === 1;
        } catch (error) {
            if (error.code !== 11000) throw error;
            const retry = await collection.updateOne(filter, { $inc: { count: 1 } });
            return retry.modifiedCount === 1;
        }
    };

    return async ({ email, ip }) => {
        const limits = configuration();
        const time = now();
        const window = Math.floor(time / limits.windowMs);
        const end = (window + 1) * limits.windowMs;
        const expiry = new Date(end + 60000);
        const retryAfter = Math.max(1, Math.ceil((end - time) / 1000));
        const key = (scope, value) =>
            scope +
            ":" +
            end +
            ":" +
            createHmac("sha256", getJwtSecret()).update(value).digest("hex");
        // Charge global and IP budgets before creating any account counter.
        if (
            !(await reserve("global:" + end, limits.global, expiry)) ||
            !(await reserve(key("ip", ip), limits.ip, expiry))
        )
            return { retryAfter };
        if (!email) return {};
        const accountId = key("account", email);
        if (!(await reserve(accountId, limits.account, expiry))) return { retryAfter };
        // A correct password releases only its own account reservation.
        return {
            releaseAccount: () =>
                collection.updateOne(
                    { _id: accountId, count: { $gt: 0 } },
                    { $inc: { count: -1 } }
                ),
        };
    };
}

module.exports = { createLoginLimiter, readLoginLimits };

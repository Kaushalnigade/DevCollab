const DEFAULTS = Object.freeze({
    validityMinutes: 10,
    sessionMinutes: 30,
    credentialMinutes: 5,
    cooldownSeconds: 60,
    maxResends: 3,
    resendWindowMinutes: 15,
    maxAttempts: 5,
    sessionsPerEmail: 3,
    sessionsPerIp: 10,
    sendBudgetPerDay: 100,
});

const SETTINGS = Object.freeze({
    validityMinutes: "OTP_VALIDITY_MINUTES",
    sessionMinutes: "OTP_SESSION_MINUTES",
    credentialMinutes: "OTP_CREDENTIAL_MINUTES",
    cooldownSeconds: "OTP_RESEND_COOLDOWN_SECONDS",
    maxResends: "OTP_MAX_RESENDS",
    resendWindowMinutes: "OTP_RESEND_WINDOW_MINUTES",
    maxAttempts: "OTP_MAX_ATTEMPTS",
    sessionsPerEmail: "OTP_SESSIONS_PER_EMAIL_PER_HOUR",
    sessionsPerIp: "OTP_SESSIONS_PER_IP_PER_HOUR",
    sendBudgetPerDay: "OTP_EMAIL_SENDS_PER_DAY",
});

class OtpConfigurationError extends Error {
    constructor() {
        super("OTP configuration is missing or invalid.");
        this.name = "OtpConfigurationError";
        this.code = "OTP_CONFIGURATION_INVALID";
    }
}

const readOtpConfig = (env = process.env) => {
    const secret = env.OTP_HMAC_SECRET;
    if (
        typeof secret !== "string" ||
        Buffer.byteLength(secret) < 32 ||
        /\s/.test(secret) ||
        /^(?:your|replace|change|example|placeholder)[_-]/i.test(secret)
    ) {
        throw new OtpConfigurationError();
    }

    const config = { secret };
    for (const [key, setting] of Object.entries(SETTINGS)) {
        const raw = env[setting];
        const value = raw === undefined || raw === "" ? DEFAULTS[key] : Number(raw);
        if (
            (raw !== undefined && raw !== "" && !/^\d+$/.test(raw)) ||
            !Number.isSafeInteger(value) ||
            value < 1 ||
            value > 100000
        ) {
            throw new OtpConfigurationError();
        }
        config[key] = value;
    }
    if (
        config.validityMinutes > config.sessionMinutes ||
        config.credentialMinutes > config.sessionMinutes ||
        config.resendWindowMinutes > 60 ||
        config.sessionMinutes > 60 ||
        config.cooldownSeconds > config.resendWindowMinutes * 60
    ) {
        throw new OtpConfigurationError();
    }
    return Object.freeze(config);
};

module.exports = { readOtpConfig, OtpConfigurationError };

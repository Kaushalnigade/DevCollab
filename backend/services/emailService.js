const nodemailer = require("nodemailer");

const CONNECTION_TIMEOUT_MS = 10_000;
const GREETING_TIMEOUT_MS = 10_000;
const SOCKET_TIMEOUT_MS = 20_000;

class EmailServiceError extends Error {
    constructor(message, code, diagnostic = DIAGNOSTIC_RESULTS.unexpected) {
        super(message);
        this.name = "EmailServiceError";
        this.code = code;
        this.diagnostic = diagnostic;
    }
}

const DIAGNOSTIC_RESULTS = Object.freeze({
    missingConfiguration: Object.freeze({
        category: "Missing environment variables",
        code: "EMAIL_NOT_CONFIGURED",
    }),
    invalidConfiguration: Object.freeze({
        category: "Invalid SMTP configuration",
        code: "EMAIL_CONFIGURATION_INVALID",
    }),
    invalidAppPassword: Object.freeze({
        category: "Invalid App Password format",
        code: "EMAIL_APP_PASSWORD_FORMAT_INVALID",
    }),
    authentication: Object.freeze({
        category: "SMTP authentication failure",
        code: "SMTP_AUTHENTICATION_FAILED",
    }),
    tls: Object.freeze({
        category: "TLS negotiation failure",
        code: "SMTP_TLS_NEGOTIATION_FAILED",
    }),
    timeout: Object.freeze({
        category: "Connection timeout",
        code: "SMTP_CONNECTION_TIMEOUT",
    }),
    connection: Object.freeze({
        category: "DNS or connection failure",
        code: "SMTP_DNS_OR_CONNECTION_FAILED",
    }),
    addressRejected: Object.freeze({
        category: "Sender or recipient rejected",
        code: "SMTP_ADDRESS_REJECTED",
    }),
    unexpected: Object.freeze({
        category: "Unexpected SMTP error",
        code: "SMTP_UNEXPECTED_ERROR",
    }),
});

const classifySmtpError = (error) => {
    const providerCode = typeof error?.code === "string" ? error.code.toUpperCase() : "";
    const command = typeof error?.command === "string" ? error.command.toUpperCase() : "";
    const responseCode = Number(error?.responseCode);
    const providerMessage = typeof error?.message === "string" ? error.message : "";

    if (providerCode === "EAUTH" || command === "AUTH" || [534, 535].includes(responseCode)) {
        return DIAGNOSTIC_RESULTS.authentication;
    }

    if (
        providerCode === "ETLS" ||
        command === "STARTTLS" ||
        providerCode.startsWith("ERR_TLS_") ||
        providerCode.startsWith("ERR_SSL_")
    ) {
        return DIAGNOSTIC_RESULTS.tls;
    }

    if (
        providerCode === "ETIMEDOUT" ||
        (providerCode === "ESOCKET" && /\b(?:timed?\s*out|timeout)\b/i.test(providerMessage))
    ) {
        return DIAGNOSTIC_RESULTS.timeout;
    }

    if (
        [
            "ENOTFOUND",
            "EAI_AGAIN",
            "EDNS",
            "ECONNECTION",
            "ECONNREFUSED",
            "ECONNRESET",
            "EHOSTUNREACH",
            "ENETUNREACH",
            "EPIPE",
            "ESOCKET",
        ].includes(providerCode)
    ) {
        return DIAGNOSTIC_RESULTS.connection;
    }

    if (
        ["MAIL FROM", "RCPT TO"].includes(command) ||
        (responseCode >= 550 && responseCode <= 554)
    ) {
        return DIAGNOSTIC_RESULTS.addressRejected;
    }

    return DIAGNOSTIC_RESULTS.unexpected;
};

const getSafeDiagnostic = (error) => {
    const diagnostic = error instanceof EmailServiceError ? error.diagnostic : null;
    const safeResult = Object.values(DIAGNOSTIC_RESULTS).find((result) => result === diagnostic);

    return safeResult || DIAGNOSTIC_RESULTS.unexpected;
};

const isEmailAddress = (value) =>
    typeof value === "string" && /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(value);

const isSenderAddress = (value) => {
    if (typeof value !== "string" || /[\x00-\x1f\x7f]/.test(value)) return false;
    if (isEmailAddress(value)) return true;

    const displayNameMatch = value.match(/^(?:"([^"<>]+)"|([^"<>,;]+))\s*<([^<>\s]+)>$/);

    if (!displayNameMatch) return false;

    const displayName = displayNameMatch[1] || displayNameMatch[2];
    return Boolean(displayName.trim() && isEmailAddress(displayNameMatch[3]));
};

const readConfiguration = (env) => {
    const host = typeof env.SMTP_HOST === "string" ? env.SMTP_HOST.trim().toLowerCase() : "";
    const port = Number(env.SMTP_PORT);
    const user = typeof env.SMTP_USER === "string" ? env.SMTP_USER.trim() : "";
    const password = typeof env.SMTP_APP_PASSWORD === "string" ? env.SMTP_APP_PASSWORD : "";
    const from = typeof env.SMTP_FROM === "string" ? env.SMTP_FROM.trim() : "";

    if (!host || !Number.isInteger(port) || !user || !password || !from) {
        throw new EmailServiceError(
            "Email delivery is not configured. Set the backend SMTP environment variables.",
            "EMAIL_NOT_CONFIGURED",
            DIAGNOSTIC_RESULTS.missingConfiguration
        );
    }

    if (
        host !== "smtp.gmail.com" ||
        port !== 587 ||
        !isEmailAddress(user) ||
        !isSenderAddress(from)
    ) {
        throw new EmailServiceError(
            "Email delivery configuration is invalid. Check the backend SMTP settings.",
            "EMAIL_CONFIGURATION_INVALID",
            DIAGNOSTIC_RESULTS.invalidConfiguration
        );
    }

    if (!/^[A-Za-z0-9]{16}$/.test(password)) {
        throw new EmailServiceError(
            "The SMTP App Password format is invalid. Check the backend SMTP settings.",
            "EMAIL_APP_PASSWORD_FORMAT_INVALID",
            DIAGNOSTIC_RESULTS.invalidAppPassword
        );
    }

    return { host, port, user, password, from };
};

const validateMessage = (message) => {
    if (!message || typeof message !== "object") {
        throw new EmailServiceError("Email message is invalid.", "EMAIL_MESSAGE_INVALID");
    }

    const { to, subject, text, html } = message;
    if (
        !isEmailAddress(to) ||
        typeof subject !== "string" ||
        !subject.trim() ||
        /[\r\n]/.test(subject) ||
        (text !== undefined && typeof text !== "string") ||
        (html !== undefined && typeof html !== "string") ||
        (text === undefined && html === undefined)
    ) {
        throw new EmailServiceError("Email message is invalid.", "EMAIL_MESSAGE_INVALID");
    }

    return {
        to,
        subject,
        ...(text !== undefined ? { text } : {}),
        ...(html !== undefined ? { html } : {}),
    };
};

const createEmailService = ({ env = () => process.env, transporterFactory } = {}) => {
    const readEnv = typeof env === "function" ? env : () => env;
    const hasInjectedTransporterFactory = typeof transporterFactory === "function";
    const createTransporter =
        transporterFactory || ((options) => nodemailer.createTransport(options));
    let transporter;
    let sender;

    const getTransporter = () => {
        const currentEnv = readEnv();
        const isAutomatedTest =
            currentEnv.NODE_ENV === "test" ||
            currentEnv.DEVCOLLAB_TEST_MODE === "1" ||
            Boolean(currentEnv.NODE_TEST_CONTEXT);

        if (isAutomatedTest && !hasInjectedTransporterFactory) {
            throw new EmailServiceError(
                "SMTP delivery is disabled in automated test environments.",
                "EMAIL_DISABLED_IN_TEST"
            );
        }

        if (transporter) return transporter;

        const configuration = readConfiguration(currentEnv);
        const transportOptions = {
            host: configuration.host,
            port: configuration.port,
            secure: false,
            requireTLS: true,
            auth: {
                user: configuration.user,
                pass: configuration.password,
            },
            connectionTimeout: CONNECTION_TIMEOUT_MS,
            greetingTimeout: GREETING_TIMEOUT_MS,
            socketTimeout: SOCKET_TIMEOUT_MS,
            tls: {
                minVersion: "TLSv1.2",
            },
        };

        try {
            transporter = createTransporter(transportOptions);
        } catch (error) {
            throw new EmailServiceError(
                "Email delivery is temporarily unavailable.",
                "EMAIL_TRANSPORT_UNAVAILABLE",
                classifySmtpError(error)
            );
        }

        sender = configuration.from;
        return transporter;
    };

    const sendEmail = async (message) => {
        const safeMessage = validateMessage(message);
        const currentTransporter = getTransporter();

        try {
            await currentTransporter.sendMail({ from: sender, ...safeMessage });
            return { accepted: true };
        } catch (error) {
            throw new EmailServiceError(
                "Email delivery failed. Please try again later.",
                "EMAIL_DELIVERY_FAILED",
                classifySmtpError(error)
            );
        }
    };

    return { sendEmail };
};

const defaultEmailService = createEmailService();

module.exports = {
    EmailServiceError,
    createEmailService,
    getSafeDiagnostic,
    validateEmailConfiguration: () => {
        readConfiguration(process.env);
    },
    sendEmail: defaultEmailService.sendEmail,
};

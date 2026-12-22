const { isIP } = require("node:net");

function integer(env, key, fallback, min, max) {
    const raw = env[key] ?? String(fallback);
    const value = Number(raw);
    if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < min || value > max) {
        throw new Error("Invalid " + key);
    }
    return value;
}

function readSecurityConfig(env = process.env) {
    const origins = (env.CLIENT_ORIGINS ?? "http://localhost:5173")
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean);
    if (
        !origins.length ||
        origins.some((value) => {
            try {
                const url = new URL(value);
                return !["http:", "https:"].includes(url.protocol) || url.origin !== value;
            } catch {
                return true;
            }
        })
    )
        throw new Error("Invalid CLIENT_ORIGINS");
    const proxies = (env.TRUSTED_PROXY_IPS ?? "")
        .split(",")
        .map((ip) => ip.trim())
        .filter(Boolean);
    if (proxies.some((ip) => !isIP(ip))) throw new Error("Invalid TRUSTED_PROXY_IPS");
    const hsts = env.HTTPS_HSTS_ENABLED ?? "false";
    if (!["true", "false"].includes(hsts)) throw new Error("Invalid HTTPS_HSTS_ENABLED");
    return {
        origins,
        proxies,
        hsts: hsts === "true",
        jsonBytes: integer(env, "JSON_BODY_LIMIT_BYTES", 102400, 8192, 1048576),
        authBytes: integer(env, "AUTH_BODY_LIMIT_BYTES", 8192, 1024, 32768),
        socketBytes: integer(env, "SOCKET_MAX_BUFFER_BYTES", 32768, 8192, 131072),
        socketEvents: integer(env, "SOCKET_EVENTS_PER_10_SECONDS", 90, 5, 300),
    };
}

const originAllowed = (origins, origin) => origin === undefined || origins.includes(origin);

function socketOptions(config, origins = config.origins) {
    return {
        maxHttpBufferSize: config.socketBytes,
        cors: {
            origin: origins,
            methods: ["GET", "POST"],
            allowedHeaders: ["Authorization", "Content-Type"],
        },
        allowRequest: (request, done) => done(null, originAllowed(origins, request.headers.origin)),
    };
}

module.exports = { integer, readSecurityConfig, originAllowed, socketOptions };

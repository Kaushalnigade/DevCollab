const jwt = require("jsonwebtoken");
const { isEmailVerificationEnabled } = require("../config/emailVerification");
const LIFETIME_SECONDS = 7 * 24 * 3600;

function getJwtSecret(env = process.env) {
    const secret = env.JWT_SECRET;
    if (
        typeof secret !== "string" ||
        Buffer.byteLength(secret) < 32 ||
        !secret.trim() ||
        /^(?:your|replace|example|placeholder)[_-]/i.test(secret)
    ) {
        throw new Error("Invalid JWT_SECRET");
    }
    return secret;
}

function readJwtSettings(env = process.env) {
    const issuer = env.JWT_ISSUER ?? "devcollab";
    const audience = env.JWT_AUDIENCE ?? "devcollab-web";
    const legacy = env.JWT_ACCEPT_LEGACY ?? "true";
    if (
        ![issuer, audience].every((value) => /^[A-Za-z0-9._:/-]{1,128}$/.test(value)) ||
        !["true", "false"].includes(legacy)
    )
        throw new Error("Invalid JWT settings");
    return { issuer, audience, acceptLegacy: legacy === "true" };
}

const tokenVersion = (user) => user.tokenVersion || 0;

const issueAccessToken = (user) => {
    const enforced = isEmailVerificationEnabled();
    if (enforced && !user.emailVerifiedAt) throw new Error("Email verification required.");
    const { issuer, audience } = readJwtSettings();
    return jwt.sign(
        { id: user._id.toString(), kind: "access", ver: tokenVersion(user), verified: enforced },
        getJwtSecret(),
        { expiresIn: LIFETIME_SECONDS, algorithm: "HS256", issuer, audience }
    );
};

const verifyAccessToken = (token) => {
    if (typeof token !== "string" || token.length > 4096 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token))
        throw new Error("Invalid access token");
    const { issuer, audience, acceptLegacy } = readJwtSettings();
    const claims = jwt.verify(token, getJwtSecret(), { algorithms: ["HS256"] });
    if (
        !claims ||
        !Number.isSafeInteger(claims.exp) ||
        !Number.isSafeInteger(claims.iat) ||
        claims.iat > Math.floor(Date.now() / 1000) + 30 ||
        claims.exp <= claims.iat ||
        claims.exp - claims.iat > LIFETIME_SECONDS ||
        typeof claims.id !== "string" ||
        !/^[a-f0-9]{24}$/i.test(claims.id)
    ) {
        throw new Error("Invalid access token");
    }
    if (claims.kind !== undefined && claims.kind !== "access")
        throw new Error("Invalid token type");
    if (claims.ver !== undefined && (!Number.isSafeInteger(claims.ver) || claims.ver < 0)) {
        throw new Error("Invalid token version");
    }
    if (claims.verified !== undefined && typeof claims.verified !== "boolean") {
        throw new Error("Invalid verification claim");
    }
    const legacy = claims.iss === undefined && claims.aud === undefined;
    if (
        legacy
            ? !acceptLegacy
            : claims.iss !== issuer ||
              claims.aud !== audience ||
              claims.kind !== "access" ||
              !Number.isSafeInteger(claims.ver) ||
              typeof claims.verified !== "boolean"
    )
        throw new Error("Invalid token scope");
    return claims;
};

const isAuthorizedUser = (user, claims) => {
    if (!user || !claims || tokenVersion(user) !== (claims.ver ?? 0)) return false;
    if (isEmailVerificationEnabled()) {
        return Boolean(
            user.emailVerifiedAt &&
            claims.kind === "access" &&
            claims.verified === true &&
            Number.isSafeInteger(claims.ver)
        );
    }
    return true;
};

module.exports = {
    issueAccessToken,
    verifyAccessToken,
    isAuthorizedUser,
    tokenVersion,
    getJwtSecret,
    readJwtSettings,
};

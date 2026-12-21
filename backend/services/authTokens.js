const jwt = require("jsonwebtoken");
const { isEmailVerificationEnabled } = require("../config/emailVerification");

const tokenVersion = (user) => user.tokenVersion || 0;

const issueAccessToken = (user) => {
    const enforced = isEmailVerificationEnabled();
    if (enforced && !user.emailVerifiedAt) throw new Error("Email verification required.");
    return jwt.sign(
        { id: user._id.toString(), kind: "access", ver: tokenVersion(user), verified: enforced },
        process.env.JWT_SECRET,
        { expiresIn: "7d", algorithm: "HS256" }
    );
};

const verifyAccessToken = (token) => {
    const claims = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
    if (
        !claims ||
        !Number.isSafeInteger(claims.exp) ||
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

module.exports = { issueAccessToken, verifyAccessToken, isAuthorizedUser, tokenVersion };

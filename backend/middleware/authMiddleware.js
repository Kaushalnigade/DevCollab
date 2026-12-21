const User = require("../models/User");
const { verifyAccessToken, isAuthorizedUser } = require("../services/authTokens");

const protect = async (req, res, next) => {
    const authorization = req.headers.authorization || "";
    const match = authorization.match(/^Bearer\s+(.+)$/i);
    if (!match) {
        return res.status(401).json({ message: "Not Authorized" });
    }

    try {
        const decoded = verifyAccessToken(match[1]);
        const user = await User.findById(decoded.id).select("-password");
        if (!isAuthorizedUser(user, decoded)) {
            return res.status(401).json({ message: "Not Authorized" });
        }

        req.user = user;
        return next();
    } catch {
        return res.status(401).json({ message: "Not Authorized" });
    }
};

module.exports = { protect };

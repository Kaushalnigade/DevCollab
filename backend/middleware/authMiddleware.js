const jwt = require("jsonwebtoken");
const User = require("../models/User");

const protect = async (req, res, next) => {
  let token;

  console.log("\n========== AUTH DEBUG ==========");

  console.log("Authorization Header:");
  console.log(req.headers.authorization);

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith("Bearer")
  ) {
    try {

      token = req.headers.authorization.split(" ")[1];

      console.log("\nExtracted Token:");
      console.log(token);

      const decoded = jwt.verify(
        token,
        process.env.JWT_SECRET
      );

      console.log("\nDecoded JWT:");
      console.log(decoded);

      req.user = await User.findById(decoded.id).select("-password");

      console.log("\nAuthenticated User:");
      console.log(req.user);

      console.log("\nAuthentication Successful");
      console.log("===============================\n");

      next();

    } catch (error) {

      console.log("\nJWT Verification Failed");
      console.log(error.message);

      return res.status(401).json({
        message: "Not Authorized",
      });

    }
  }

  if (!token) {

    console.log("\nNo Token Received");

    return res.status(401).json({
      message: "Not Authorized",
    });

  }
};

module.exports = { protect };
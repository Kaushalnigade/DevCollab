const { protect } = require("../middleware/authMiddleware");
const express = require("express");

const { registerUser, loginUser, getMe, updateMe } = require("../controllers/authController");
const { deleteMyAccount } = require("../controllers/accountController");
const {
    isEmailVerificationEnabled,
    isAccountManagementEnabled,
} = require("../config/emailVerification");
const { authenticateLogin } = require("../middleware/login");
const {
    startRegistration,
    loginWithVerification,
    confirmVerification,
    resendVerification,
    completeRegistration,
} = require("../controllers/verificationController");
const management = require("../controllers/accountManagementController");

const router = express.Router();
router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});

const verifiedOnly = (handler) => (req, res, next) => {
    if (!isEmailVerificationEnabled()) return res.status(404).json({ message: "Not found." });
    return handler(req, res, next);
};

router.post("/register", (req, res) =>
    isEmailVerificationEnabled() ? startRegistration(req, res) : registerUser(req, res)
);

router.post("/login", authenticateLogin, (req, res) =>
    isEmailVerificationEnabled() ? loginWithVerification(req, res) : loginUser(req, res)
);

router.post("/verification/confirm", verifiedOnly(confirmVerification));
router.post("/verification/resend", verifiedOnly(resendVerification));
router.post("/register/complete", verifiedOnly(completeRegistration));

const managementOnly = (_req, res, next) => {
    if (!isAccountManagementEnabled()) return res.status(404).json({ message: "Not found." });
    return next();
};
router.post("/forgot-password", managementOnly, management.forgotPassword);
router.post("/password-reset/verify", managementOnly, management.verifyRecovery);
router.post("/password-reset/resend", managementOnly, management.resendRecovery);
router.post("/reset-password", managementOnly, management.resetPassword);
router.post("/email/change/request", managementOnly, protect, management.requestEmailChange);
router.post("/email/change/resend", managementOnly, protect, management.resendEmailChange);
router.post("/email/change/confirm", managementOnly, protect, management.confirmEmailChange);

router.get("/me", protect, getMe);
router.patch("/me", protect, updateMe);
router.delete("/me", protect, deleteMyAccount);

module.exports = router;

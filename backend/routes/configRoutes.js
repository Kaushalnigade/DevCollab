const express = require("express");
const { getPublicAIReviewLimits } = require("../controllers/configController");
const {
    isEmailVerificationEnabled,
    isAccountManagementEnabled,
} = require("../config/emailVerification");

const router = express.Router();
router.get("/ai-review-limits", getPublicAIReviewLimits);
router.get("/auth", (_req, res) => {
    res.set("Cache-Control", "no-store").json({
        emailVerificationEnabled: isEmailVerificationEnabled(),
        ...(isAccountManagementEnabled() ? { accountManagementEnabled: true } : {}),
    });
});

module.exports = router;

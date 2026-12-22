const isEmailVerificationEnabled = (env = process.env) => {
    const value = env.EMAIL_VERIFICATION_ENABLED;
    if (value === undefined || value === "" || value === "false") return false;
    if (value === "true") return true;
    throw new Error("EMAIL_VERIFICATION_ENABLED must be true or false.");
};

const isAccountManagementEnabled = (env = process.env) => {
    const value = env.ACCOUNT_MANAGEMENT_ENABLED;
    if (value === undefined || value === "" || value === "false") return false;
    if (value !== "true") throw new Error("ACCOUNT_MANAGEMENT_ENABLED must be true or false.");
    if (!isEmailVerificationEnabled(env)) {
        throw new Error("Account management requires email verification.");
    }
    return true;
};

module.exports = { isEmailVerificationEnabled, isAccountManagementEnabled };

const isEmailVerificationEnabled = (env = process.env) => {
    const value = env.EMAIL_VERIFICATION_ENABLED;
    if (value === undefined || value === "" || value === "false") return false;
    if (value === "true") return true;
    throw new Error("EMAIL_VERIFICATION_ENABLED must be true or false.");
};

module.exports = { isEmailVerificationEnabled };

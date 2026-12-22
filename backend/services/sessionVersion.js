// Save this document with the account change, using the same transaction when applicable.
function invalidateAccountSessions(user) {
    user.$inc("tokenVersion", 1);
}

module.exports = { invalidateAccountSessions };

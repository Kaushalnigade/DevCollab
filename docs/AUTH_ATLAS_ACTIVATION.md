# Controlled Atlas authentication activation

## Prepare the target

1. Rehearse on a separate Atlas database with synthetic accounts and controlled inboxes. For the intended deployment, confirm the cluster and exact application database name, the available backup and restore procedure, and a maintenance window. Choose an Atlas deployment with writable replica-set or sharded transaction support. Keep the authentication collections unsharded unless the shard keys support all of the required unique indexes.
2. In Atlas Network Access, allow only the backend's egress IP and the operator's temporary IP, or use the appropriate private connection. In Database Access, create a dedicated app user with `readWrite` on the application database and restrict it to the target cluster. The backend needs CRUD, collection creation, index creation and index inspection in that database. The startup check also needs `hello` and read-only transactions. A runtime user with a custom role must have these equivalent capabilities. [Atlas IP access](https://www.mongodb.com/docs/atlas/security/ip-access-list/) · [Atlas database users](https://www.mongodb.com/docs/atlas/security-add-mongodb-users/) · [MongoDB transactions](https://www.mongodb.com/docs/manual/core/transactions-production-consideration/)
3. In a private shell, open the Atlas connection with the target database in the URI. Supply the database password at the prompt. Keep the app URI in the deployment secret store. [MongoDB Shell options](https://www.mongodb.com/docs/mongodb-shell/reference/options/)

    ```powershell
    mongosh 'mongodb+srv://<atlas-host>/<application-db>?authSource=admin' --username '<database-user>' --password
    ```

## Inspect the existing user population

Run the following in that `mongosh` session after replacing the expected database and verifying the cluster in Atlas. The queries print counts.

```javascript
if (db.getName() !== "<application-db>") throw Error("Wrong database");
const h = db.hello();
if (
    (!h.setName && h.msg !== "isdbgrid") ||
    !h.isWritablePrimary ||
    !h.logicalSessionTimeoutMinutes
) {
    throw Error("A writable transaction-capable deployment is required");
}
printjson({
    users: db.users.countDocuments(),
    unverified: db.users.countDocuments({ emailVerifiedAt: null }),
    missingOrBlankEmail: db.users.countDocuments({ $or: [{ email: null }, { email: /^\s*$/ }] }),
});
printjson(
    db.users
        .aggregate([
            { $match: { email: { $type: "string" } } },
            { $group: { _id: { $toLower: { $trim: { input: "$email" } } }, total: { $sum: 1 } } },
            { $match: { total: { $gt: 1 } } },
            { $count: "conflictingNormalizedEmails" },
        ])
        .toArray()
);
```

Investigate conflicts, invalid formats, and accounts whose owners cannot reach their inboxes privately before enforcement. Preserve account IDs and workspace references. The normal transition verifies an existing account after a correct password and a code from its registered inbox. Current verified users sign in normally. Activation requires existing sessions to sign in again. Do not bulk-set `emailVerifiedAt` or infer inbox ownership from historic usage. Forgot password requires a verified, accessible inbox. For inaccessible addresses, agree on a separate identity proof and recovery procedure before activation. Keep verification disabled if essential users are blocked.

## Provision and verify the indexes

With application writes paused for the rollout, run the following on the approved target database. The index commands also create missing collections. Resolve duplicate or incompatible indexes with the database operator before retrying. Avoid dropping indexes or changing user data during this check. [MongoDB unique indexes](https://www.mongodb.com/docs/manual/core/index-unique/)

```javascript
if (db.getName() !== "<application-db>") throw Error("Wrong database");
db.users.createIndex({ email: 1 }, { unique: true });
db.loginratelimits.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
db.otpverificationsessions.createIndex({ email: 1, purpose: 1, status: 1 });
db.otpverificationsessions.createIndex({ userId: 1, status: 1 });
db.otpverificationsessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
db.otpregistrationcredentials.createIndex({ digest: 1 }, { unique: true });
db.otpregistrationcredentials.createIndex({ verificationSessionId: 1 }, { unique: true });
db.otpregistrationcredentials.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
db.otpratelimits.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });

for (const name of [
    "users",
    "loginratelimits",
    "otpverificationsessions",
    "otpregistrationcredentials",
    "otpratelimits",
]) {
    printjson({ collection: name, indexes: db.getCollection(name).getIndexes() });
}
const session = db.getMongo().startSession();
try {
    session.startTransaction({ readConcern: { level: "snapshot" } });
    const target = session.getDatabase(db.getName());
    for (const name of [
        "users",
        "otpverificationsessions",
        "otpregistrationcredentials",
        "otpratelimits",
    ]) {
        target.getCollection(name).findOne({ _id: "__auth_readiness_probe__" }, { _id: 1 });
    }
    session.commitTransaction();
    print("Read-only transaction passed");
} finally {
    session.endSession();
}
```

Compare the full keys and options, including TTL `0`, uniqueness and the absence of partial or sparse restrictions on the required indexes. Run the inspection and transaction again as the runtime DB user. Validate write permissions by exercising registration, password reset and rollback in staging on synthetic accounts. The read-only probe alone checks topology and read permissions.

## Activate in stages

1. Deploy the backend and frontend together with both flags `false`. Confirm `GET /api/config/auth` returns `{"emailVerificationEnabled":false}` and smoke-test legacy sign-in in staging. Use a private, independent random value of at least 32 bytes for each of `JWT_SECRET` and `OTP_HMAC_SECRET`. Configure the five SMTP settings in the backend secret store. Set exact `CLIENT_ORIGINS` and the browser-reachable API and Socket.IO URLs. Test SMTP only with approved inboxes in staging.
2. During the window, set `EMAIL_VERIFICATION_ENABLED=true` with `ACCOUNT_MANAGEMENT_ENABLED=false` consistently across all backend instances and restart. In PowerShell, check `Invoke-RestMethod "$apiBase/api/config/auth"` after setting `$apiBase` to the backend origin. Expect the email flag to be true and the account-management property to be absent. Validate the new and existing user flows and confirm refreshed sessions can use REST and sockets.
3. Set `ACCOUNT_MANAGEMENT_ENABLED=true` and restart consistently. Expect both capability flags to be true. Run the [account management checklist](ACCOUNT_MANAGEMENT.md#manual-validation-checklist) with authorized canaries. Monitor delivery failures, rate-limit responses, authorization failures and session revocation.

## Diagnose startup and plan rollback

| Startup code                 | Check                                                                                      |
| ---------------------------- | ------------------------------------------------------------------------------------------ |
| `AUTH_CONFIG`, `HTTP_CONFIG` | JWT secret, issuer, audience, numeric limits, port and exact origins.                      |
| `EMAIL_CONFIG`               | Valid flag combination, OTP secret and Gmail SMTP configuration.                           |
| `DB_CONFIG`, `DB_CONNECT`    | Database selected in the URI, host DNS and SRV lookup, IP access, network and credentials. |
| `AUTH_INDEXES`               | Full unique email index, login TTL index and database user's index permissions.            |
| `OTP_DATABASE`               | Transaction support and the exact OTP collections and indexes above.                       |
| `HTTP_LISTEN`                | Port ownership and availability.                                                           |

Pause account management by setting only its flag to `false` first. Pausing it leaves verified sign-in enforced and committed changes intact. Finish or expire outstanding challenges before reopening pre-existing workflows. If verification must also be disabled, coordinate the restart across all replicas. Turning it off restores legacy registration and unverified login, and earlier unexpired JWTs with matching versions may become usable again. If that regression in access is unacceptable, rotate the signing secret across all instances before resuming traffic and require sign-in again. Outstanding OTP rows and registration credentials remain until expiry or an authorized invalidation. Review their lifetime before re-enabling. Preserve committed password and email changes and investigate incidents before restoring data.

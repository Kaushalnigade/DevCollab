# Account recovery and email changes

## Activation

`ACCOUNT_MANAGEMENT_ENABLED=false` is the default. When set to `true`, the backend also requires `EMAIL_VERIFICATION_ENABLED=true`, the existing JWT and OTP secrets, valid SMTP configuration, and a writable MongoDB deployment with transaction support. Startup validates those prerequisites and refuses to listen if they fail. The [email verification guide](AUTH_EMAIL_VERIFICATION.md#activation-and-database-preparation) lists the base indexes and settings. The React frontend reads `GET /api/config/auth` and shows Forgot password and Change email only when the server returns `accountManagementEnabled: true`. A disabled server omits that property and returns 404 for the new endpoints.

Initialize the following index in the intended database before enabling account management. Verify that the existing unique index on `users.email` is present. The existing OTP TTL and uniqueness indexes remain required.

```javascript
db.getCollection("otpverificationsessions").createIndex({ userId: 1, status: 1 });
db.getCollection("otpverificationsessions").getIndexes();
db.getCollection("users").getIndexes();
```

The reset credential uses the existing `otpregistrationcredentials` collection with a separate purpose value. No data migration or new credential collection is required. Deploy the index before activating the code. TTL indexes perform eventual cleanup. The service checks deadlines and state independently for every verification and credential consumption.

## Workflows

Password recovery accepts a normalized email and issues a generic challenge response. Only an existing verified account receives a code. Unknown and unverified addresses follow the same challenge and resend responses, account and IP quotas, and expiry rules. OTP delivery runs outside the response. Confirmed delivery activates the code. A failed or ambiguous delivery cannot activate the sent code. Recovery before email verification cannot grant access. Users who cannot access their mailbox need a separately approved recovery process.

On OTP success, the server issues a random 256-bit credential with a five-minute default lifetime, capped by the original challenge expiry. MongoDB stores its digest and the purpose and session reference. Only the password reset endpoint accepts it. The OTP session binds the authorization to the user and a keyed fingerprint of the account ID, email, password hash, verification timestamp and token version. The reset transaction consumes the credential, saves the bcrypt password hash, increments the token version and invalidates outstanding account challenges and credentials. The response contains no JWT. The user signs in again with the exact new password.

To change email, a verified user signs in, opens Profile, and submits a different email plus their current password. The code is sent to the proposed address. Confirmation requires the same authenticated user and account context. The transaction checks uniqueness against the existing user index, confirms the code, changes the verified address and timestamp, increments the token version, and invalidates outstanding account challenges and credentials. The same user ID preserves ownership and membership. The previous email receives a security notice. The profile PATCH endpoint continues to reject direct email edits while email verification is enforced.

Reset and email change disconnect active sockets after commit. Access tokens from before the change fail the existing version check in REST and Socket.IO. A failed transaction leaves the password or email, existing sessions and unconsumed authorization intact. Existing account deletion removes bound challenges and credentials in its transaction and cannot be reversed by a recovery request.

The code and temporary reset credential live in React memory. Closing the flow, navigating away or refreshing removes them from the page. The server protects against reuse until expiration independently of UI state. An already submitted final mutation can still commit after a browser closes or cancels the screen. When in doubt, check the security notice and sign in with the updated credentials.

## API contracts

All paths below start with `/api/auth`. Responses are served with `Cache-Control: no-store`.

| POST path              | Fields                                     | Successful response                                   | Access              |
| ---------------------- | ------------------------------------------ | ----------------------------------------------------- | ------------------- |
| /forgot-password       | email                                      | 202 with generic message and challenge fields         | Public              |
| /password-reset/verify | verificationId, otp                        | 200 with resetCredential and expiresAt                | Public              |
| /password-reset/resend | verificationId                             | 202 with generic message and updated challenge fields | Public              |
| /reset-password        | resetCredential, password, confirmPassword | 200 with sign-in message                              | Public              |
| /email/change/request  | newEmail, currentPassword                  | 202 with challenge fields                             | Verified access JWT |
| /email/change/resend   | verificationId                             | 202 with updated challenge fields                     | Verified access JWT |
| /email/change/confirm  | verificationId, otp                        | 200 with updated email and sign-in message            | Verified access JWT |

Challenge fields are `verificationRequired`, `verificationId`, `expiresAt`, `otpExpiresAt` and `resendAvailableAt`. OTPs are six-digit strings, including leading zeroes. Invalid input, stale or expired credentials, incorrect codes and password mismatches return 400. Email change returns 409 if the proposed email is already in use after valid authorization. Protected routes return 401 for invalid access tokens. Quota failures return 429 with `Retry-After`. Configuration and service failures return a sanitized 503. Recovery delivery failures do not alter the public response.

## Limits and delivery

All four purposes share the configured OTP email and trusted-IP session limits, rolling send limits, and daily send budget. Defaults are 10-minute codes, five incorrect attempts within an hour, a 60-second resend cooldown, up to three resends in 15 minutes and a 30-minute challenge session. The existing `OTP_*` overrides apply. Account management adds durable hourly admission counters for its operations in the existing OTP limit collection. The IP ceiling per operation is `OTP_SESSIONS_PER_IP_PER_HOUR × (OTP_MAX_ATTEMPTS + OTP_MAX_RESENDS)`. Authenticated email changes also have an account ceiling per operation of `OTP_SESSIONS_PER_EMAIL_PER_HOUR × (OTP_MAX_RESENDS + 1)`. The hourly global ceiling per operation uses `LOGIN_MAX_GLOBAL_ATTEMPTS`. Current-password checks share the existing login password attempt limiter and its shorter configurable window.

The existing Gmail and Nodemailer service sends plain-text and HTML messages. Success notices go to the registered email for password reset and to the previous address for email changes. Delivery occurs after commit, uses the shared daily budget and is best effort. Failures never roll back a change. Ambiguous sends are not automatically retried. Pending sends and notices are in-process, so a restart can interrupt delivery. A user can request a fresh code under the normal limits.

Generic responses reduce enumeration. Database execution time can still vary, shared OTP limits reveal recent activity to someone who can repeatedly request codes for an address, and the legacy duplicate registration response still signals account existence. Decoy challenges use the same budget to keep responses consistent, so bogus requests can exhaust it temporarily. The default is suitable for an isolated trial. Before broader use, assess ingress rate limiting, delivery monitoring and abuse controls. For higher-assurance deployments, require confirmation through the previous email or another trusted factor before changing the address, and define a recovery procedure for unavailable old inboxes. [OWASP password recovery guidance](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html) · [OWASP email-change guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html#changing-a-users-registered-email-address)

## Refresh the disposable environment after approval

1. Confirm the local MongoDB replica set is writable and that the launcher points exclusively to `127.0.0.1:27028/devcollab_otp_manual` in `devcollabOtpTest`. Stop only the isolated backend and frontend. Retain the replica set, synthetic accounts, separate secrets, SMTP settings, disposable uploads and previous backend snapshot.
2. Follow the [source snapshot refresh procedure](AUTH_SECURITY.md#refresh-the-disposable-backend-after-approval). Point the launcher at the new snapshot. Preserve its local database guard, loopback listeners, AI restriction, upload path, trusted origins and shared Socket.IO settings. The launcher copies the email verification setting explicitly. In its profile-loading path, validate the new setting as `true` or `false` when present, then add `process.env.ACCOUNT_MANAGEMENT_ENABLED = profile.ACCOUNT_MANAGEMENT_ENABLED ?? "false";` beside the existing `EMAIL_VERIFICATION_ENABLED` assignment. Keep its `verifyEmailVerificationReadiness()` call after the guarded database connection and before listening. Keep the existing login rate-limit index initialization and verification.
3. From PowerShell, open only the disposable database using the URI below. Verify the database name and writable primary before running the index commands under [Activation](#activation).

    ```powershell
    mongosh 'mongodb://127.0.0.1:27028/devcollab_otp_manual?replicaSet=devcollabOtpTest&directConnection=true'
    ```

    ```javascript
    if (
        db.getName() !== "devcollab_otp_manual" ||
        db.hello().setName !== "devcollabOtpTest" ||
        !db.hello().isWritablePrimary
    ) {
        throw new Error("This is not the writable disposable OTP database");
    }
    ```

4. Keep the current email verification setting and leave `ACCOUNT_MANAGEMENT_ENABLED=false` for the initial smoke test. Start the backend from its existing isolated launcher directory using `node .\launch-devcollab.cjs`. In a separate fresh PowerShell session from the repository's `frontend` directory, use the commands below. Install nothing and source no ordinary environment files for this refresh.

    ```powershell
    $env:VITE_API_URL = 'http://127.0.0.1:5501/api'
    $env:VITE_SOCKET_URL = 'http://127.0.0.1:5501'
    node --input-type=module -e "import {createServer} from 'vite'; const server = await createServer({envDir:false, server:{host:'127.0.0.1', port:5174, strictPort:true}}); await server.listen(); server.printUrls();"
    ```

5. Check `Invoke-RestMethod http://127.0.0.1:5501/api/config/auth` and open [the isolated frontend](http://127.0.0.1:5174). Verify profile, sign-in and sockets against the disposable test instance. For the separately approved actual OTP exercise, set both enable flags to `true` in the isolated environment file and restart only that backend. Both capability flags must be true. To pause Step 5, set only `ACCOUNT_MANAGEMENT_ENABLED=false` in that file and restart. This preserves Step 4 email verification settings and data.

## Manual validation checklist

1. Use a synthetic verified user and two inboxes you control. Sign in on two browser sessions. In a third signed-out window, open Forgot password. Check that known and unknown addresses show the same message, and that the known inbox receives a code.
2. Try a wrong code, wait for the resend countdown, resend and confirm the old code fails. Verify the new code. Try mismatched passwords, then complete with a matching password. Expect sign-in, a security notice and both existing sessions revoked. Verify the old password fails and the exact new one works.
3. In Profile, confirm the ordinary email field is read-only. Try Change email with the wrong password, then a correct password and a different controlled inbox. Confirm the new inbox gets the code. Complete the change and verify logout, a notice in the previous inbox, new-email sign-in, and unchanged team and project access.
4. Start and cancel each flow, reload midway, and check that it restarts safely. Check the form at mobile width. Try a synthetic unverified account and confirm it cannot recover a password through this flow.
5. Turn off only account management in the isolated configuration and verify that the new screens and endpoints are unavailable while ordinary verified login and registration still work.

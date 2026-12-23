# Email verification authentication

Email verification is disabled by default. With `EMAIL_VERIFICATION_ENABLED=false` or unset, the existing registration and login contract remains available. Setting it to true switches the frontend and backend to the flows below.

## API

All bodies are JSON. Unknown fields are rejected on the verification endpoints. Dates are ISO 8601 timestamps. Responses contain no OTP or credential digests.

`GET /api/config/auth` is public, has `Cache-Control: no-store`, and returns `emailVerificationEnabled`. With [account management](ACCOUNT_MANAGEMENT.md) enabled, it also returns `accountManagementEnabled: true`. Registration and Profile use these settings. An unavailable or invalid response prompts the user to retry.

| Endpoint                            | Request                                                                                                          | Success                                                                                                   |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| POST /api/auth/register             | {"email":"person@example.test"}                                                                                  | 202 with verificationRequired, verificationId, expiresAt, otpExpiresAt, resendAvailableAt                 |
| POST /api/auth/login                | {"email":"person@example.test","password":"<password>"}                                                          | 200 with message and token for verified users, or 202 with the verification fields for an unverified user |
| POST /api/auth/verification/confirm | {"verificationId":"<id>","otp":"<six digits>"}                                                                   | 200 with registrationCredential and expiresAt for registration, or message and token for an existing user |
| POST /api/auth/verification/resend  | {"verificationId":"<id>"}                                                                                        | 202 with the updated verification fields                                                                  |
| POST /api/auth/register/complete    | {"registrationCredential":"<credential>","name":"<name>","password":"<password>","confirmPassword":"<password>"} | 201 with message and user, followed by normal login                                                       |

Invalid input, expired challenges and invalid credentials return 400. Duplicate registration returns 409. Rate limits and resend cooldown return 429. Delivery or verification service failures return 503. Verification endpoints return 404 while disabled. Protected endpoints return 401 for invalid or unauthorized access tokens.

Duplicate-email responses disclose whether an address is registered. This is an intentional usability tradeoff and can enable account enumeration. Login errors remain generic for incorrect credentials.

## Flows

Registration sends a code to the normalized email without creating a user. Confirmation exchanges the code for a short-lived single-use credential. Completion consumes it and creates the verified user in one transaction. The client must keep the credential private and must not send an email at completion.

Existing users first enter their password. Only a correct password can initiate verification. Confirmation checks the original account context, updates the existing user and increments the token version in the same transaction. A normal access token is returned after commit. Existing verified users log in normally.

When enforcement is enabled, protected REST routes and Socket.IO require a verified user, an access token issued under enforcement and the current token version. Existing tokens from before activation cannot grant access. Users must log in again. Socket events and outgoing notifications recheck current authorization. While enforcement is enabled, email changes require the dedicated verified workflow if activated. Account deletion removes associated verification sessions and credentials inside its transaction and retains abuse counters.

## Activation and database preparation

Use the [Atlas activation guide](AUTH_ATLAS_ACTIVATION.md) for operator commands, permissions and rollout checkpoints.

See [authentication security](AUTH_SECURITY.md) for login limits, JWT migration, proxy settings and refreshing the disposable backend after a code update.

Set `EMAIL_VERIFICATION_ENABLED=true` only for a coordinated test or deployment. Configure the dedicated `OTP_HMAC_SECRET`, `JWT_SECRET` and existing SMTP settings privately. The JWT secret must contain at least 32 bytes. `OTP_HMAC_SECRET` is raw UTF-8 text of at least 32 bytes. Generate a random value locally as described in [OTP foundation](OTP_FOUNDATION.md). Keep both secrets out of version control.

MongoDB must be a writable replica set or sharded deployment supporting transactions. The application checks topology, required indexes and a read-only transaction before listening. It validates SMTP configuration without sending an email. Successful SMTP delivery and write permissions still require an authorized environment check.

An operator must provision the following indexes before enabling the feature. Run these commands only against the intended database with appropriate authorization. The application does not create OTP indexes automatically.

    db.getCollection("otpverificationsessions").createIndex({ email: 1, purpose: 1, status: 1 })
    db.getCollection("otpverificationsessions").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
    db.getCollection("otpregistrationcredentials").createIndex({ digest: 1 }, { unique: true })
    db.getCollection("otpregistrationcredentials").createIndex({ verificationSessionId: 1 }, { unique: true })
    db.getCollection("otpregistrationcredentials").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
    db.getCollection("otpratelimits").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })

Verify the indexes with getIndexes() on each collection. Test transaction commits and rollbacks using the isolated integration suite before deployment. The startup read-only probe does not verify write permissions.

Disabling enforcement restores legacy registration and allows unverified accounts and tokens again. Review that security impact before rollback. Changing an email while disabled clears verification and increments the token version. Existing accounts are never automatically verified or deleted. Users without access to their email need a separately approved recovery process.

## Frontend behavior

With verification enabled, registration asks for email, then the code, then the name and matching passwords. Successful registration returns to sign-in. A 202 from login opens the same code screen and clears the password. A successful login or existing-user confirmation returns the access JWT, which uses the existing session storage. OTPs and registration credentials stay in the page's memory. Refresh or cancellation starts a new flow.

The code field supports keyboard entry, paste and mobile one-time-code autofill. The interface uses server deadlines for expiry and resend. When a 429 has a `Retry-After` header, the UI uses it. When the server reports that the resend budget is exhausted without a retry time, the screen blocks further resends for that challenge and offers a way to restart. The backend still enforces its durable limits after a restart.

## Coordinated local test

1. Use a separate test checkout or isolated local configuration and a disposable MongoDB replica set with synthetic accounts. Point `MONGODB_URI` only at that database. Use a separate database name from normal development.
2. With verification disabled, start the backend with `npm start` from `backend` and register a synthetic account for the existing-user verification case. Stop that backend. Provision and check the OTP indexes listed above against the disposable database.
3. For a separately authorized real SMTP check, configure the Gmail settings documented in [Development](DEVELOPMENT.md). Run the explicit-send diagnostic from `backend` with an email inbox you control. Use an approved test inbox for the subsequent OTP test as well. Verify receipt without recording the code.
4. Set `EMAIL_VERIFICATION_ENABLED=true` in the isolated backend configuration, restart with `npm start`, and run `npm run dev` from `frontend`. Point the frontend at this test backend with `VITE_API_URL` if it differs from the default `http://localhost:5000/api`. Allow the frontend origin in `CLIENT_ORIGINS`. Check the capability response is true before opening Register.
5. Register a new test account. Check code entry and resend cooldown, complete registration, then sign in and open the dashboard. Verify that Profile shows a verified email and lets you save a name change. Sign out and confirm the dashboard requires sign-in.
6. Sign in with the synthetic legacy account. Check that the password is accepted before the code step, that completing the code step opens the dashboard, and that another login needs only the password. Refresh or cancel during a separate verification attempt to confirm the UI restarts safely.
7. If startup refuses activation, check the feature setting, JWT and OTP secret requirements, SMTP configuration, the database topology and the actual index definitions. Fix readiness in the test environment and restart. To resume legacy testing, restore `EMAIL_VERIFICATION_ENABLED=false` and restart in that environment.

### Automated browser check

Point `DEVCOLLAB_TEST_CHROME` at an installed Chrome executable. Run `npm run test:auth:browser` from `frontend`, or run `node --test ../frontend/integration/authBrowser.mjs` from `backend` to reuse that directory's MongoDB binary cache. The suite uses a temporary browser profile, the existing loopback MongoDB test harness and mocked email delivery. It validates the UI through the real Express API. Frontend unit tests with `npm test` cover response parsing and validation independently.

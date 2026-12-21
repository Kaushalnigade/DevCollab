# Email verification authentication

Email verification is disabled by default. With EMAIL_VERIFICATION_ENABLED=false or unset, the existing registration and login contract remains available. Setting it to true switches registration and login to the flows below. The frontend must support these responses before activation.

## API

All bodies are JSON. Unknown fields are rejected on the verification endpoints. Dates are ISO 8601 timestamps. Responses contain no OTP or credential digests.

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

When enforcement is enabled, protected REST routes and Socket.IO require a verified user, an access token issued under enforcement and the current token version. Existing tokens from before activation cannot grant access. Users must log in again. Socket events and outgoing notifications recheck current authorization. Profile email changes are blocked while enabled. Account deletion removes associated verification sessions and credentials inside its transaction and retains abuse counters.

## Activation and database preparation

Set EMAIL_VERIFICATION_ENABLED=true only after Step 3 is ready. Configure the dedicated OTP_HMAC_SECRET, JWT_SECRET and existing SMTP settings privately. The JWT secret must contain at least 32 bytes. OTP_HMAC_SECRET is raw UTF-8 text of at least 32 bytes. Generate a random value locally as described in OTP_FOUNDATION.md. Never commit it.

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

## Step 3 integration

Handle both 200 and 202 responses from login. For registration, collect email first, show the code form after 202, then collect name and matching passwords after confirmation. Store the short-lived registration credential only for the completion step. Use the server timestamps for resend and expiry displays. On 429 wait until the permitted time or retry later. On 503 show a temporary delivery failure. Redirect to login after 201. Do not store OTPs or credentials in logs or persistent browser storage.

# OTP backend foundation

The OTP service powers the opt-in authentication flows described in [Email verification authentication](AUTH_EMAIL_VERIFICATION.md). The server supplies the request IP. A reverse proxy must have a deliberately configured trust chain before the application relies on forwarded IPs.

## Configuration

Set a dedicated, randomly generated OTP_HMAC_SECRET of at least 32 bytes in the backend environment before invoking the service. Keep it separate from JWT_SECRET. The example contains no secret. Configuration is checked when the OTP service is called, so the existing application can start without OTP settings.

The secret is used as raw UTF-8 text, without hex or Base64 decoding. A locally generated 64-character hex string is suitable. In PowerShell, run `node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"` and place the output in the local backend environment file as OTP_HMAC_SECRET. Keep the output private and do not commit the file.

The optional settings and defaults are listed in backend/.env.example. The code rejects invalid values and requires the code and credential lifetimes to fit within the session. Session and resend windows may be at most 60 minutes, and the cooldown must fit within the resend window.

## Storage and lifecycle

An OTP verification session contains the normalized email, purpose, optional user reference, timestamps, status and an HMAC digest bound to the session and purpose. The active challenge is stored inside the session. Prior challenge digests prevent a resent code from accidentally repeating within that session. Plaintext codes are sent through the existing email service and are never stored.

A send is reserved in a transaction before contacting SMTP. The challenge remains pending and unusable until delivery completes and the same challenge is still current. A failed or ambiguous send invalidates the pending challenge. The service does not retry SMTP. A late delivery may reach the inbox, but its code cannot activate a replaced challenge. A process failure can leave an unusable pending session until expiry.

Successful registration verification returns a random 256-bit credential once. Only its SHA-256 digest is stored. It is bound to the email, session and registration purpose and expires no later than its parent. The completion endpoint consumes the credential and creates the verified user in the same MongoDB transaction.

## Rate limits

New sessions use fixed UTC hour windows for each email and IP. Incorrect codes use a rolling one-hour window per email, shared across purposes and replacement sessions. Each session also retains its own failed-attempt count across resends. Fixed session and global send windows allow a burst at a window boundary. Email sends use a fixed UTC day global budget, including failed and ambiguous delivery attempts.

The email gate enforces a rolling resend window and cooldown across sessions and purposes. The first send plus the configured number of resends are allowed within that window. Replacement sessions count as sends in the same window. Rate-limit keys use HMACs for email and IP identifiers. Changing the HMAC secret invalidates outstanding codes and changes these keys.

MongoDB transactions and the unique indexes are required. Use a replica set or sharded deployment that supports transactions, and ensure model indexes are built before enabling routes. Expiration is checked in application code. TTL indexes only remove old documents eventually.

Provision the OTP indexes explicitly using the [activation instructions](AUTH_EMAIL_VERIFICATION.md#activation-and-database-preparation). On startup with verification enabled, DevCollab verifies the index definitions and runs a read-only transaction check. The isolated replica set validates commit and rollback.

## Verification

Run the backend unit tests and the isolated integration suite from the backend directory with npm test and npm run test:integration. The integration harness creates a temporary loopback MongoDB replica set and uses mocked email delivery. It does not send email or call Gemini.

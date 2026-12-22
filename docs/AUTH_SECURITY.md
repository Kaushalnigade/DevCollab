# Authentication security

## Login and sessions

The login endpoint shares one password-checking path in both email verification modes. The limiter first charges a global budget and a trusted-IP budget. It then reserves an account attempt before bcrypt runs. Reservations count as failures until the password succeeds. A correct password releases its own reservation and preserves the shared IP budget and earlier account failures. Unknown accounts use the same counters and a dummy bcrypt hash. Limits return HTTP 429 and Retry-After in seconds.

Windows are fixed UTC intervals. Burst traffic around a boundary can use both intervals. The expiry timestamp keeps expired counters eligible for TTL cleanup. Each request computes the current window so authorization does not depend on how soon MongoDB deletes a record. The global budget caps new IP and account records per window. Heavy traffic can exhaust that budget and temporarily delay legitimate sign-ins. An ingress limiter is still appropriate for production.

| Setting                      | Default       |
| ---------------------------- | ------------- |
| LOGIN_WINDOW_MINUTES         | 15            |
| LOGIN_MAX_ACCOUNT_FAILURES   | 5             |
| LOGIN_MAX_IP_ATTEMPTS        | 30            |
| LOGIN_MAX_GLOBAL_ATTEMPTS    | 10000         |
| JWT_ISSUER                   | devcollab     |
| JWT_AUDIENCE                 | devcollab-web |
| JWT_ACCEPT_LEGACY            | true          |
| JSON_BODY_LIMIT_BYTES        | 102400        |
| AUTH_BODY_LIMIT_BYTES        | 8192          |
| SOCKET_MAX_BUFFER_BYTES      | 32768         |
| SOCKET_EVENTS_PER_10_SECONDS | 90            |
| TRUSTED_PROXY_IPS            | Empty         |
| HTTPS_HSTS_ENABLED           | false         |

Use a private random JWT_SECRET of at least 32 UTF-8 bytes in each deployment. Changing it requires sign-in again and changes the pseudonymous rate-limit keys. New access tokens use HS256, a seven-day expiry and explicit issuer and audience. Deploy identical values on all API instances. During rollout the default accepts old signed tokens without issuer and audience if their remaining claims, account version and verification state qualify. Set JWT_ACCEPT_LEGACY=false after seven days or sooner if a forced sign-in is acceptable. Scoped tokens with mismatched claims are rejected immediately.

Ordinary logout clears the browser session and its sockets. A copied token remains usable until expiry or server-side invalidation. Account deletion removes the user, and verification and legacy email changes increment the account token version. The session-version helper schedules an atomic increment when saving the account document. Future password reset and verified email change should save the credential or email update and version increment in one transaction, then disconnect account sockets after commit. Individual remote logout would need a server-backed session identifier or revocation list and is outside this change. Keep frontends free of script injection because JavaScript running on the frontend origin can access sessionStorage.

New passwords retain the six-character minimum and reject values over bcrypt's 72-byte limit. Login and account deletion preserve legacy bcrypt comparison and exact whitespace under the auth request size ceiling. New email input uses shared normalization. Existing broadly formatted legacy addresses still work when the verification flow does not need to deliver email to such an address. Duplicate registration still returns 409, which discloses account existence. Generic registration and recovery responses would require a separate compatibility decision.

## HTTP and real-time controls

The Express API returns nosniff, frame denial, a no-referrer policy, API-only CSP and cross-origin resource policy suitable for a frontend on a separate origin. It removes X-Powered-By. Configure a frontend CSP on the React hosting origin separately. Enable HSTS only when the API is consistently available over HTTPS. The application emits HSTS only when Express considers the request secure.

Set CLIENT_ORIGINS to the exact comma-separated frontend origins, including scheme and any port, with no trailing slash. The backend rejects other browser origins and handles trusted preflights. REST and Socket.IO share the allowlist. Requests without an Origin header still require the usual authentication. Direct deployments ignore forwarded IP headers. Behind a reverse proxy, add only that proxy's exact IP addresses to TRUSTED_PROXY_IPS, have it sanitize forwarding headers, and restrict direct access to the backend. Sharing an allowlisted proxy with untrusted callers can defeat IP attribution.

JSON is limited to 100 KiB for feature routes and 8 KiB for authentication endpoints by default. Malformed JSON returns 400 and an oversized body returns 413. URL-encoded bodies are not parsed. Multipart source uploads retain their existing separate 1 MiB file limit.

Socket.IO validates JWTs and room membership, rechecks auth before delivery, disconnects at expiry and suppresses redundant joins. Incoming project chat accepts an object containing only text up to 8 KiB. The Engine.IO packet cap is separate. Events above the ten-second budget are dropped per connection. This is an in-memory bound, so a multi-instance deployment should also rate limit handshakes at ingress and use a compatible adapter for cross-instance revocation and delivery.

## Local security checks

Run npm test and npm run test:integration from backend, npm test from frontend, and the isolated Chrome command in [Email verification](AUTH_EMAIL_VERIFICATION.md#automated-browser-check). The harness uses a temporary database and mock email. For an authorized disposable manual exercise, try ordinary login, invalid credentials, resend and logout. Confirm the cooldown clears, protected endpoints require authentication, and normal profile saves and downloads work. Allowlisted preflights should succeed. A disallowed origin should receive 403. Browser Network can show status and Retry-After without inspecting token or password payloads.

## Refresh the disposable backend after approval

The disposable launcher uses a separate backend source snapshot. Leave its environment file, MongoDB data directory and uploads folder in place. Stop only the disposable backend before refreshing it. Copy the current application JavaScript for app.js and the config, controllers, middleware, models, routes, services, socket and utils directories to a fresh sibling snapshot. Exclude actual environment files, server.js, node_modules, uploads and test data. Preserve the old snapshot privately. Use the new snapshot and retain the existing local MongoDB URI and data-directory guard when updating the disposable launcher.

The repository server creates the LoginRateLimit TTL index before serving requests. The disposable launcher uses its own direct startup sequence. Before activating the refreshed copy, add an awaited LoginRateLimit.createIndexes() after its guarded database connection, use socketOptions(readSecurityConfig()) when constructing its Socket.IO server, and pass the same configuration to setupSocket. Preserve its existing loopback listener, upload directory and AI route restriction. Keep verification off until the refreshed copy passes a smoke check on ports 5501 and 5174. [Isolated activation instructions](AUTH_EMAIL_VERIFICATION.md#coordinated-local-test)

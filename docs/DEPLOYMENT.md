# Production deployment

## Hosting layout

Run one small Linux VPS with a stable public egress IP, Caddy, Node.js 24 LTS and a persistent disk. Caddy serves the Vite build and proxies the API and Socket.IO on the same HTTPS origin. Run one backend process under systemd. Keep the application database in a transaction-capable Atlas deployment. Check HTTPS, Atlas connectivity and outbound Gmail STARTTLS on TCP 587 from the selected host before opening the site. This layout keeps the API port private and avoids a second hosting service. [Node.js releases](https://nodejs.org/en/about/previous-releases) · [Caddy HTTPS](https://caddyserver.com/docs/quick-starts/https) · [Caddy reverse proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)

Use a private persistent filesystem for uploaded source files, separate from the release directory and the public web root. A mounted data volume makes disk availability independently checkable. A persistent VPS root disk can also work if the upload directory survives release replacement and the service configuration is adjusted accordingly. Keep one backend replica because Socket.IO room state and pending email delivery are process-local. This setup has no separate object store or high-availability failover.

## 1. Prepare the target

1. Reserve the public hostname, stable server IP and persistent storage. Allow inbound 80 and 443 to Caddy, restrict SSH to your administration network, and keep Node on loopback.
2. Mount the upload volume at `/srv/devcollab-data` and create `/srv/devcollab-data/uploads` with owner-only read and write access for a dedicated, unprivileged `devcollab` service user. Create a separate public build directory at `/srv/devcollab-web`.
3. In Atlas, give a dedicated runtime user `readWrite` on the application database only. Restrict it to the target cluster and allowlist the VPS egress IP. The runtime needs index creation and inspection for startup. A narrower custom role must allow the same operations and transactions. Keep backup and administration accounts separate. Use the existing [Atlas readiness checklist](AUTH_ATLAS_ACTIVATION.md) for the nine authentication indexes and transaction verification. [Atlas database users](https://www.mongodb.com/docs/atlas/security-add-mongodb-users/) · [Atlas IP access list](https://www.mongodb.com/docs/atlas/security/ip-access-list/)
4. Confirm the environment's Gmail mailbox and Gemini project are intended for this application. Use an app password for SMTP and a scoped Gemini API key. Review provider limits and set budget alerts where available. Only submit source code you are authorized to share with the AI provider.

## 2. Configure secrets and build

Use an owner-readable systemd environment file at `/etc/devcollab/backend.env` with mode `0600`, or inject these values from the host secret manager. Start from [the backend environment example](../backend/.env.example). Replace `https://devcollab.example.com` with the actual origin. Keep the application database name in the Atlas URI, use independent random JWT and OTP HMAC secrets, and keep them stable across releases. Rotating the JWT secret revokes sessions and rotating the HMAC secret invalidates outstanding challenges. Configure the exact production origin and trust only the loopback proxy.

```dotenv
NODE_ENV=production
HOST=127.0.0.1
PORT=5000
CLIENT_ORIGINS=https://devcollab.example.com
TRUSTED_PROXY_IPS=127.0.0.1
HTTPS_HSTS_ENABLED=true
UPLOAD_DIRECTORY=/srv/devcollab-data/uploads
EMAIL_VERIFICATION_ENABLED=true
ACCOUNT_MANAGEMENT_ENABLED=true
JWT_ISSUER=devcollab
JWT_AUDIENCE=devcollab-web
JWT_ACCEPT_LEGACY=false
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
```

Set `MONGODB_URI`, `JWT_SECRET`, `OTP_HMAC_SECRET`, `SMTP_USER`, `SMTP_APP_PASSWORD`, `SMTP_FROM` and `GEMINI_API_KEY` privately. `GEMINI_API_KEY` is needed for real AI reviews. The backend starts without it. See the environment example for AI limits, OTP expiry and throttles, request size limits and Socket.IO budgets. On a host with a private build login, build from the repository root using the committed lockfiles.

```sh
npm --prefix backend ci --omit=dev
npm --prefix frontend ci
VITE_API_URL=/api VITE_SOCKET_URL= npm --prefix frontend run build
```

Publish the contents of `frontend/dist` under the public build directory. Keep the previous release's hashed `assets/` files during the rollout so clients with a previously loaded page can still fetch lazy-loaded routes. Serve `index.html` without long-lived caching. Keep the previous verified build and backend checkout for rollback. Vite uses the public build-time URL settings and the browser derives the Socket.IO origin when `VITE_SOCKET_URL` is empty. For split hosting use `VITE_API_URL=https://api.example.com/api`, `VITE_SOCKET_URL=https://api.example.com`, and set `CLIENT_ORIGINS` to the frontend's exact HTTPS origin.

## 3. Route traffic and start the backend

Use the following Caddy site as a template.

```caddyfile
devcollab.example.com {
    @backend path /api /api/* /socket.io /socket.io/* /healthz
    handle @backend {
        reverse_proxy 127.0.0.1:5000
    }

    handle {
        root * /srv/devcollab-web/current
        route {
            try_files {path} /index.html
            header /index.html Cache-Control "no-cache"
            file_server
        }
    }
}
```

Use the distribution's packaged Caddy service and validate the configuration with `caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile`. Review proxy access-log settings and avoid logging authorization headers, request bodies, sensitive query strings or upload contents. Keep DNS, certificate issuance and firewall checks in the deployment checklist. [Caddy SPA routing](https://caddyserver.com/docs/caddyfile/patterns#single-page-apps-spas)

Example systemd service with Node installed at `/usr/bin/node` and the current release linked at `/opt/devcollab/current`. Verify these paths before installation. The mount-point condition is for the dedicated volume layout above.

```ini
[Unit]
Description=DevCollab backend
After=network-online.target
Wants=network-online.target
RequiresMountsFor=/srv/devcollab-data/uploads
ConditionPathIsMountPoint=/srv/devcollab-data

[Service]
Type=simple
User=devcollab
Group=devcollab
WorkingDirectory=/opt/devcollab/current/backend
EnvironmentFile=/etc/devcollab/backend.env
ExecStart=/usr/bin/node server.js
Restart=on-failure
RestartSec=5
UMask=0077
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/srv/devcollab-data/uploads

[Install]
WantedBy=multi-user.target
```

Before cutover, verify `curl -fsS http://127.0.0.1:5000/healthz`. This returns HTTP 200 with `{"status":"ok"}` when the backend can reach MongoDB, and HTTP 503 with a generic response otherwise. Startup stops on invalid configuration or failed database readiness. Use the service journal's startup stage to diagnose issues. Add monitoring for failed health checks, disk usage, Gmail delays, and Gemini errors or quota saturation.

## 4. Verify before releasing

1. Pause writes and keep the previous instance offline during any upload or database migration. If reusing the database, copy the existing upload directory into the private target volume by stored basename, preserving bytes. Verify a count and checksum manifest privately. Resolve missing or conflicting basenames before going live. Existing stored Windows paths are resolved by generated file name. This release does not rewrite stored MongoDB file paths.
2. After provisioning, check the Atlas authentication indexes and the Analytics indexes below. Review existing orphaned file or review references by count only. Do not delete or relink old data as part of deployment. Keep delete operations away from concurrent writes to the same project or team during maintenance. Dependency checks do not serialize every child write against parent deletion.
3. Check HTTPS, `/healthz`, both flags from `/api/config/auth`, authenticated Socket.IO, and an unrelated HTTPS origin rejection. Reload a deep link such as `/analytics` to verify the SPA fallback. Verify disposable uploads and downloads after a backend restart and review disk ownership.
4. Perform the [remaining live account-management checks](ACCOUNT_MANAGEMENT.md#manual-validation-checklist) with an already verified test account and controlled inboxes. Verify both notices, session revocation and unchanged workspace access. Test one approved, nonsensitive Gemini review, its saved history, notifications and Analytics. Record skipped or deferred checks before opening access. Confirm intended existing users can open their registered inboxes. Leave inaccessible legacy accounts unchanged.
5. Apply ingress abuse limits suitable for the intended audience, especially for sign-in, OTP, uploads and AI. The application already enforces OTP and login quotas, payload limits and same-file AI locking. It does not provide a workspace-wide daily upload or Gemini usage quota. Keep early access restricted until the external checks pass.

### Analytics index and plan checks

Run only against the intended database with an authorized operator. Confirm these index key patterns with `getIndexes()`.

| Collection          | Key                                     |
| ------------------- | --------------------------------------- |
| `reviews`           | `{ project: 1, team: 1, createdAt: 1 }` |
| `reviewactivities`  | `{ review: 1, createdAt: 1 }`           |
| `aireviewhistories` | `{ review: 1, createdAt: 1 }`           |

Use a representative, access-approved project and short UTC date range to review a read-only `explain("executionStats")`. Compare the winning plan, keys and documents examined, and returned rows. Also time `GET /api/analytics` for representative users and date ranges, including event lookups and broad scopes. The isolated test verifies index availability and the plan using a hint. It establishes neither an Atlas latency baseline nor production capacity. Project and team totals reflect current access. Review totals and approval rate use reviews created in the selected period. Activity uses event dates and AI findings use saved run dates.

## Backup and rollback

Keep database and upload backups encrypted, off the application host and paired by release and timestamp. If managed Atlas backups are unavailable, pause writes while taking a scoped MongoDB archive and the matching upload copy. Record collection counts and upload hashes, then verify recovery in a separate scratch database and directory before relying on it. Reuse the existing verified backup procedure and protect SMTP, JWT, OTP and database secrets separately. Never route the app or send verification emails from a scratch restore. [Atlas backup and restore](https://www.mongodb.com/docs/atlas/backup-restore-cluster/)

For a code or build regression, stop writes, switch both release links back to the last compatible version, keep the current data and security settings, restart and verify health, authentication, sockets and a known upload. A build that depended on original absolute upload paths may be incompatible after a host move. Test it or roll forward. Restore database and uploads as a matched pair only after approval for the data-loss window and successful scratch verification. Confirm the runtime user and upload directory before bringing the service back. Defer removing any temporary Atlas user or synthetic fixture until exact targets and effects are approved.

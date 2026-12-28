# Private deployment and production checklist

Run one Ubuntu 24.04 LTS VPS with Node.js 24 LTS, Caddy and a persistent upload volume. Use one backend process under systemd because Socket.IO rooms and pending email delivery are process-local. Caddy serves Vite and proxies REST and Socket.IO on one HTTPS origin. Keep the initial demo invite-only and use synthetic data. [Node releases](https://nodejs.org/en/about/previous-releases) · [Caddy WebSocket proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)

## 1. Hosting and budget

| Component          | Recommended setup and expected cost                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OCI VPS and volume | `VM.Standard.A1.Flex` in the tenancy home region, 1 OCPU and 6 GB RAM, 50 GB boot and 50 GB data. Eligible compute and volumes can cost $0/month. The current Always Free totals are 1,500 OCPU-hours, 9,000 GB-hours and 200 GB combined block storage. Check capacity, IPv4 pricing and the console estimate before provisioning. Oracle may reclaim idle instances. [OCI Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) |
| Alternative VPS    | If OCI has no capacity, price an available Hetzner shared plan with at least 4 GB RAM, a primary IPv4 address and a data volume. Use $10–15/month as a planning allowance and verify the actual quote, taxes and region. Hetzner permits TCP 587. [Hetzner pricing](https://www.hetzner.com/cloud/) · [SMTP policy](https://docs.hetzner.com/cloud/servers/faq/)                                                                                                                       |
| Database           | A separate Atlas Free project and replica set costs $0/month where available. The 512 MB tier is suitable for a small demo. [Atlas pricing](https://www.mongodb.com/pricing) · [Atlas Free limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/)                                                                                                                                                                                                              |
| DNS and HTTPS      | Use a subdomain you control and Caddy’s ACME certificate. An existing domain adds no registration charge. Budget registrar fees separately if a domain is needed. [Caddy HTTPS](https://caddyserver.com/docs/automatic-https)                                                                                                                                                                                                                                                          |
| Email and AI       | Use an eligible existing Gmail mailbox with a dedicated App Password. The Gemini Developer API lists a free tier for the existing `gemini-3.6-flash` model, subject to region, project and quota. Review the actual key’s tier and obtain approval before enabling billing. Submit synthetic source only. [Gmail SMTP](https://developers.google.com/workspace/gmail/imap/imap-smtp) · [Gemini model and pricing](https://aistudio.google.com/docs/models/gemini-3.6-flash)            |

OCI documents a new-tenancy outbound restriction on TCP 25. DevCollab uses authenticated TCP 587. Verify the VM’s egress and the demo key before relying on email or AI. [OCI SMTP restriction](https://docs.oracle.com/en-us/iaas/releasenotes/changes/f7e95770-9844-43db-916c-6ccbaf2cfe24/)

## 2. Host, firewall and persistent uploads

After hosting approval, provision Ubuntu on an Arm or x86-64 VM with a stable egress IP, SSH keys, and a freshly attached data volume. Set the cloud firewall and subnet rules to allow TCP 22 from the administration IP and TCP 443 from approved reviewers’ IPs. Allow TCP 80 publicly for the ACME HTTP challenge and HTTPS redirect. Keep port 5000 closed. Point the hostname’s A record directly at the VM. Add IPv6 only when its access restrictions are in place. The hostname may appear in public certificate transparency logs.

Keep your SSH connection open while configuring the host firewall. Inspect any rules installed by the Ubuntu cloud image and verify another SSH session before closing the first. Substitute your actual IPv4 CIDRs.

```bash
sudo apt update
sudo apt install -y ca-certificates curl openssl caddy ufw age
sudo nft list ruleset
ADMIN_CIDR=192.0.2.10/32
REVIEWER_CIDR=192.0.2.20/32
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow from "$ADMIN_CIDR" to any port 22 proto tcp
sudo ufw allow from "$ADMIN_CIDR" to any port 443 proto tcp
sudo ufw allow from "$REVIEWER_CIDR" to any port 443 proto tcp
sudo ufw allow 80/tcp
sudo ufw enable
sudo ufw status numbered
```

Select the exact current Node 24 LTS patch from the [official archive](https://nodejs.org/dist/latest-v24.x/). Verify the package against the official checksums and [release signatures](https://github.com/nodejs/node#verifying-binaries). The unit expects `/usr/local/bin/node`.

```bash
NODE_VERSION=v24.x.y
case "$(uname -m)" in aarch64) node_arch=arm64 ;; x86_64) node_arch=x64 ;; *) exit 1 ;; esac
archive="node-$NODE_VERSION-linux-$node_arch.tar.xz"
cd "$(mktemp -d)"
curl -fsSLO "https://nodejs.org/dist/$NODE_VERSION/$archive"
curl -fsSLO "https://nodejs.org/dist/$NODE_VERSION/SHASUMS256.txt"
grep -F "  $archive" SHASUMS256.txt | sha256sum -c - &&
    sudo tar -xJf "$archive" -C /opt &&
    sudo ln -sfn "/opt/node-$NODE_VERSION-linux-$node_arch/bin/node" /usr/local/bin/node &&
    sudo ln -sfn "/opt/node-$NODE_VERSION-linux-$node_arch/bin/npm" /usr/local/bin/npm
node --version
npm --version
```

Use `lsblk -f` to identify the new data volume by volume ID, size and filesystem. On the confirmed new blank volume, use `sudo mkfs.ext4 /dev/disk/by-id/<confirmed-data-volume-id>` and obtain its UUID with `sudo blkid /dev/disk/by-id/<confirmed-data-volume-id>`. Add `UUID=<data-volume-uuid> /srv/devcollab-data ext4 defaults,nodev,nosuid,noexec 0 2` to `/etc/fstab` using that volume’s UUID. Verify the mount before creating the private directory.

```bash
sudo adduser --system --group --no-create-home devcollab
sudo install -d -m 0755 /srv/devcollab-data /srv/devcollab-web/releases /opt/devcollab/releases
sudo mount /srv/devcollab-data &&
    findmnt --mountpoint /srv/devcollab-data &&
    sudo install -d -m 0700 -o devcollab -g devcollab /srv/devcollab-data/uploads
sudo -u devcollab test -w /srv/devcollab-data/uploads
```

The backend unit checks that the volume is mounted. Keep uploaded files outside the web root and the deployment directories. Monitor disk space and service health.

## 3. Isolated Atlas and provider setup

1. Create a **new Atlas project and cluster** for the demo. Allowlist the VPS’s fixed IPv4 egress as a `/32`. Add the operator’s IP temporarily if required. Record the new SRV hostname separately so it can be pinned in the service configuration.
2. Create `devcollab_demo_app` with `readWrite` scoped to `devcollab_demo` and restrict it to the demo cluster. The service needs CRUD, collection and index operations and transactions. Create a separate, scoped operator for provisioning and a scoped `read` user for backup. [Atlas database users](https://www.mongodb.com/docs/atlas/security-add-mongodb-users/) · [Atlas IP access lists](https://www.mongodb.com/docs/atlas/security/ip-access-list/)
3. Open a private `mongosh` session to the approved demo hostname. Enter the password at the prompt. Require an empty user collection and a writable replica set with sessions before creating anything.

    ```bash
    DEMO_ATLAS_HOST=your-demo-cluster.mongodb.net
    mongosh "mongodb+srv://$DEMO_ATLAS_HOST/devcollab_demo?authSource=admin" \
        --username devcollab_demo_operator --password
    ```

    ```javascript
    if (db.getName() !== "devcollab_demo") throw Error("Wrong database");
    const hello = db.hello();
    if (!hello.setName || !hello.isWritablePrimary || !hello.logicalSessionTimeoutMinutes) {
        throw Error("Writable replica set with sessions required");
    }
    if (db.users.countDocuments() !== 0) throw Error("Expected zero demo users");
    ```

4. Substitute `devcollab_demo` in [the nine-index provisioning and transaction procedure](AUTH_ATLAS_ACTIVATION.md#provision-and-verify-the-indexes). Verify the indexes and read-only transaction again as the demo runtime user. Keep all original development accounts, data, uploads and backups out of this deployment.

From the VPS, verify DNS and remote TLS before supplying credentials. These probes use neither quota nor SMTP authentication.

```bash
timeout 15 openssl s_client -brief -verify_return_error -starttls smtp \
    -connect smtp.gmail.com:587 -servername smtp.gmail.com -verify_hostname smtp.gmail.com </dev/null
timeout 15 openssl s_client -brief -verify_return_error \
    -connect generativelanguage.googleapis.com:443 -servername generativelanguage.googleapis.com \
    -verify_hostname generativelanguage.googleapis.com </dev/null
```

## 4. Build and start an approved release

Include the deployment templates in the reviewed Git release before archiving. From that trusted repository root in Bash or Git Bash, export only the reviewed source. Transfer the archive over SSH.

```bash
release=$(git rev-parse --short=12 HEAD)
git archive --output="devcollab-$release.tar.gz" HEAD backend frontend deploy
scp "devcollab-$release.tar.gz" "ubuntu@demo.example.com:"
```

On the VM, set `release` to the ID in the filename and build in a fresh directory. Run these commands as the SSH user. Each release ID is used once.

```bash
set -e
release=REPLACE_WITH_RELEASE_ID
stage=$(mktemp -d)
tar -xzf "$HOME/devcollab-$release.tar.gz" -C "$stage"
cd "$stage"
node --test deploy/check-demo-config.test.cjs
bash deploy/build-demo.sh
backend_release="/opt/devcollab/releases/$release"
web_release="/srv/devcollab-web/releases/$release"
sudo mkdir "$backend_release" "$web_release"
sudo install -d "$backend_release/backend" "$backend_release/deploy"
sudo cp -a backend/. "$backend_release/backend/"
sudo install -m 0644 deploy/check-demo-config.cjs "$backend_release/deploy/"
sudo cp -a frontend/dist/. "$web_release/"
sudo chown -R root:root "$backend_release" "$web_release"
sudo chmod -R a+rX,go-w "$backend_release" "$web_release"
```

The build uses `VITE_API_URL=/api` and the browser’s own origin for Socket.IO. It substitutes [the demo artwork](ASSET_PROVENANCE.md#deployment-artwork) in staged source only. Publish only its `frontend/dist`. If live clients may still need lazy-loaded routes, install `rsync` and carry forward the previous approved demo build’s hashed assets with `sudo rsync -a --ignore-existing /srv/devcollab-web/current/assets/ "$web_release/assets/"`. Keep `index.html` revalidated.

For first install, create the root-only backend environment from [the template](../deploy/backend.env.example). Set the exact HTTPS origin, the independently checked demo Atlas hostname and a `mongodb+srv` URI with the percent-encoded password. Include only `authSource=admin`, `retryWrites=true` and `w=majority` if URI options are needed. Generate independent random 32-byte or longer JWT and OTP HMAC secrets in private. Keep them stable across releases. Supply the demo SMTP and Gemini credentials privately. Both flags may start enabled on the empty demo after auth readiness. Keep the existing local flags and credentials independent.

```bash
sudo install -d -m 0700 /etc/devcollab
sudo install -m 0600 deploy/backend.env.example /etc/devcollab/backend.env
sudoedit /etc/devcollab/backend.env
sudo install -m 0644 deploy/devcollab.service /etc/systemd/system/devcollab.service
sudo install -m 0644 deploy/Caddyfile /etc/caddy/Caddyfile
sudo install -d /etc/systemd/system/caddy.service.d
sudoedit /etc/systemd/system/caddy.service.d/devcollab.conf
sudoedit /etc/devcollab/caddy.env
```

Set the systemd drop-in to load the Caddy environment. Populate the actual hostname and all reviewer CIDRs, separated by spaces. The Caddy access check uses the direct TCP peer. Leave sensitive routes out of any access logs.

```ini
[Service]
EnvironmentFile=/etc/devcollab/caddy.env
```

```dotenv
DEVCOLLAB_SITE=demo.example.com
DEVCOLLAB_REVIEWERS="192.0.2.10/32 192.0.2.20/32"
```

For updates, preserve the secrets and allowlist. Record the old link targets first, then pause writes before cutover. Use these commands to switch releases and verify startup. Caddy configuration validation runs with the same environment as the service.

```bash
sudo ln -s "$backend_release" /opt/devcollab/current.next
sudo mv -Tf /opt/devcollab/current.next /opt/devcollab/current
sudo ln -s "$web_release" /srv/devcollab-web/current.next
sudo mv -Tf /srv/devcollab-web/current.next /srv/devcollab-web/current
sudo systemctl daemon-reload
sudo systemd-analyze verify /etc/systemd/system/devcollab.service
sudo systemd-run --wait --pipe --collect --property=EnvironmentFile=/etc/devcollab/caddy.env \
    /usr/bin/caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
sudo systemctl enable devcollab caddy
sudo systemctl restart devcollab
curl -fsS --retry 8 --retry-connrefused http://127.0.0.1:5000/healthz
sudo systemctl restart caddy
```

Health returns HTTP 200 and `{"status":"ok"}` when MongoDB is reachable. Startup failures can be diagnosed using the sanitized stage in `sudo journalctl -u devcollab -n 30 --no-pager` and the [startup guide](AUTH_ATLAS_ACTIVATION.md#diagnose-startup-and-plan-rollback).

## 5. Synthetic demo and smoke tests

Register two synthetic users through normal OTP flows with approved inboxes. Create a demo team, accept an invitation, create a project and upload [the synthetic code fixture](../deploy/demo-example.js). Set one review to Approved and another to Changes Requested. Use one approved AI run on the fixture. Add a synthetic outsider to check access isolation. Keep the data representative of actual workflows.

| Check                  | Expected                                                                                                                                                                                                                                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ingress and SPA        | HTTPS certificate valid, HTTP redirects, TCP 5000 unreachable externally, unapproved IP denied, and an approved client can reload `/analytics`.                                                                                                                                 |
| REST and auth          | `/healthz` is 200, `/api/config/auth` reports both flags true, anonymous `/api/auth/me` is 401, and an unrelated origin receives no CORS permission.                                                                                                                            |
| Socket.IO and roles    | Approved members receive a live comment or notification. Anonymous clients and outsiders receive no workspace events or records.                                                                                                                                                |
| Uploads, review and AI | Authorized download matches the fixture after restart. Outsider download is denied. History, notifications and Analytics reflect only the seeded activity.                                                                                                                      |
| Account management     | Complete password reset and secure email change, verify both notices, reject old REST and socket sessions, then verify the replacement sign-in still has workspace access. Use the [manual checklist](ACCOUNT_MANAGEMENT.md#manual-validation-checklist) with approved inboxes. |

Recorded live checks passed for new-user OTP signup and login, authorized REST and sockets, verified-account workspace access and both flags persisting across restart. The legacy existing-user OTP check was skipped because those test inboxes were inaccessible. The live recovery attempt was interrupted. Password reset completion, email change, notice delivery, live session revocation and workspace access after those changes remain deferred. Prior automated and Atlas rehearsal passes support those flows. The demo does not use the legacy accounts.

### Analytics indexes

Verify these compound keys in the demo database after startup.

| Collection          | Key                                     |
| ------------------- | --------------------------------------- |
| `reviews`           | `{ project: 1, team: 1, createdAt: 1 }` |
| `reviewactivities`  | `{ review: 1, createdAt: 1 }`           |
| `aireviewhistories` | `{ review: 1, createdAt: 1 }`           |

Check `GET /api/analytics` for a member and outsider. Use `explain("executionStats")` on a short UTC date range with approved demo data to inspect the winning plan and documents examined. Existing hinted integration results establish index availability. Measure latency on the target host before judging capacity. [Analytics metrics](ANALYTICS.md)

## 6. Backup and rollback

Pause writes and take a matched database and upload backup. Use MongoDB Database Tools from an authorized operator host or the VPS, scoped to the exact new demo SRV endpoint. Stream both backups through `age` using the backup recipient’s **public** key. Keep the private identity off the VPS. Keep checksums and count manifests with the encrypted backup off-host. Check every pipeline’s exit status before marking the backup complete.

```bash
set -euo pipefail
umask 077
stamp=$(date -u +%Y%m%dT%H%M%SZ)
AGE_RECIPIENT=REPLACE_WITH_PUBLIC_AGE_RECIPIENT
test -n "$DEMO_ATLAS_HOST"
sudo systemctl stop devcollab
mongodump --uri="mongodb+srv://$DEMO_ATLAS_HOST/devcollab_demo?authSource=admin" \
    --username devcollab_demo_backup --archive --gzip |
    age -r "$AGE_RECIPIENT" -o "$stamp.database.archive.gz.age"
sudo tar -C /srv/devcollab-data -cf - uploads |
    age -r "$AGE_RECIPIENT" -o "$stamp.uploads.tar.age"
sha256sum "$stamp.database.archive.gz.age" "$stamp.uploads.tar.age" > "$stamp.sha256"
sudo systemctl start devcollab
```

The MongoDB Tools prompt reads the password privately. Reuse the verified secure backup prompt procedure if terminal input is unavailable. If any backup step fails, recover the paused service and retain the incomplete ciphertext separately. Verify recovery on a separate writable **local scratch** MongoDB instance with an empty restore namespace. Set `SCRATCH_UPLOAD_DIR` to a new directory in encrypted scratch storage. Use the same `stamp` recorded at backup time and compare restored document counts, indexes and upload hashes.

```bash
set -euo pipefail
sha256sum -c "$stamp.sha256"
test -n "$SCRATCH_MONGO_PORT"
age -d -i "$AGE_IDENTITY" "$stamp.database.archive.gz.age" |
    mongorestore --uri="mongodb://127.0.0.1:$SCRATCH_MONGO_PORT" --archive --gzip --stopOnError \
        --nsInclude='devcollab_demo.*' --nsFrom='devcollab_demo.*' --nsTo='devcollab_demo_restore_check.*'
mkdir -m 700 "$SCRATCH_UPLOAD_DIR"
age -d -i "$AGE_IDENTITY" "$stamp.uploads.tar.age" | tar -xf - -C "$SCRATCH_UPLOAD_DIR"
```

Set `SCRATCH_MONGO_PORT` to the dedicated scratch instance’s loopback port. Verify its identity and confirm the destination database has no collections before restoring. Keep the scratch database disconnected from application services. [Atlas backup options](https://www.mongodb.com/docs/atlas/backup-restore-cluster/) · [MongoDB restore](https://www.mongodb.com/docs/database-tools/mongorestore/)

For a code rollback, stop the backend, repoint both current links to the last verified compatible versions, restart, and check health, auth, sockets and one known upload. Preserve active data and secrets. A data rollback requires separate approval of the data-loss window and a verified matched restore of MongoDB and uploads.

## Public release gates

Keep private ingress until host smoke tests and off-host recovery pass. Before accepting public signups, settle the supported account-deletion procedure for real users, verify the deferred live account-management flows, and set an upload and Gemini usage budget. Profile currently presents account deletion as unavailable, although a protected backend endpoint exists. Existing controls enforce per-file limits, same-file AI locking and authentication throttles. Workspace-wide daily upload and Gemini quotas, failover and fully serialized workspace deletion remain outside this release. Deploy the vetted demo artwork while the original image’s redistribution rights remain unconfirmed.

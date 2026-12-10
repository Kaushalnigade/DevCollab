# Development guide

This document contains opt-in development diagnostics and maintenance notes. Commands that contact Gemini, a Socket.IO server or SMTP are manual and are not needed for normal startup or automated tests.

## Automated checks

From the repository root, enter `backend/` to run backend checks:

```powershell
# Backend unit tests
cd backend
npm test
npm run test:integration
npm run test:integration:auth
```

From the repository root, run frontend tests, lint and build:

```powershell
cd frontend
npm test
npm run lint
npm run build
```

From the repository root, check formatting and whitespace:

```powershell
npm run format:check
git diff --check
```

The backend unit-test and integration commands must be run from `backend/`; the frontend commands must be run from `frontend/`; formatting commands must be run from the repository root.

The backend integration harness uses a temporary MongoDB Memory Server replica set, synthetic fixture users, temporary upload storage and a mocked Gemini service. It is designed not to connect to the application's configured database or external AI service.

## Gemini manual diagnostic

The manual review diagnostic sends a request to the configured Gemini API and may consume API quota or incur usage charges. Use only non-sensitive sample source code and run it only when you intend to make that request.

From the repository root, enter `backend/` and run the diagnostic:

```powershell
cd backend
node scripts/manual/testReview.js
node scripts/manual/testReview.js .\path\to\sample.js
```

The optional path is resolved from the current backend working directory. The script reads `GEMINI_API_KEY` from the local `backend/.env`. Do not paste the key or private source code into logs, issues or chat.

## Socket.IO manual diagnostic

Run the backend locally, then configure these environment values in the shell or local `backend/.env`:

- `TEST_SOCKET_URL`: URL of the Socket.IO server to inspect, preferably your local server.
- `TEST_AUTH_TOKEN`: a short-lived token for a synthetic test user who has access to the selected project.
- `TEST_PROJECT_ID`: the project the test user may join.
- `TEST_REVIEW_ID`: optional review ID the user may access.
- `TEST_SOCKET_DURATION_MS`: optional run duration in milliseconds; defaults to `30000`.

From the repository root, enter `backend/` and run the diagnostic:

```powershell
cd backend
node scripts/manual/testSocket.js
```

The script joins the configured project and optional review rooms and prints events received during its run. Use only a local or explicitly authorized test server and synthetic data. Treat the token and event payloads as sensitive; do not copy them into documentation or logs shared publicly.

## SMTP diagnostic

SMTP is optional and is not called during backend startup or automated tests. It is also not wired into registration, login, team invitations or password recovery.

To configure a manual Gmail SMTP check, set the following in the local, ignored `backend/.env`:

```dotenv
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-sending-gmail-address
SMTP_APP_PASSWORD=your-google-app-password
SMTP_FROM=DevCollab <your-sending-gmail-address>
```

Use a Google App Password for `SMTP_APP_PASSWORD`; do not use the account password. Keep the real values in the ignored local `.env` and never include them in a commit, screenshot, issue or shared log. The reusable email service requires Gmail STARTTLS on port 587 and a 16-character App Password without spaces.

The manual script requires an explicit recipient and confirmation flag. **It sends one real email to the recipient you specify.** From the repository root, enter `backend/` and run it only when you intend to send that message:

```powershell
cd backend
node scripts/manual/sendTestEmail.js --to recipient@example.com --confirm-send
```

Without both `--to` and `--confirm-send`, the script exits without sending. Failure output contains only a safe diagnostic category and allowlisted code; do not add raw SMTP provider details to logs.

## Dependency security override

Both `backend/package.json` and `frontend/package.json` define an npm override that resolves the `ws` package used by `engine.io-client` to version `8.23.1`. The override was added as a targeted transitive-dependency security workaround, without changing the declared Socket.IO versions or adding a direct `ws` dependency.

Overrides can select a version outside the dependency range declared by the parent package. Keep this override under review: check the current advisory and the upstream `engine.io-client` release metadata before changing it. When a compatible upstream release includes the fix, remove the override in a separate dependency update and verify the lockfiles, `npm audit`, backend and frontend tests, lint and production build. Do not remove or broaden the override without checking those results.

The backend also scopes a `protobufjs` override to `@google/genai`, resolving `protobufjs` to `7.6.6`. This is within the SDK's declared `^7.5.4` range and addresses GHSA-vr58-973w-rrxh and GHSA-85hq-9rm8-3w8q without changing the SDK version or adding a direct `protobufjs` dependency. The lockfile had retained vulnerable `7.6.5`, so this targeted override keeps only the SDK's copy on the patched release. Recheck the SDK's declared range and current advisories before revising or removing it.

## Local configuration reminders

- `backend/.env.example` and `frontend/.env.example` are safe templates; copy them to ignored `.env` files for local use.
- `MONGODB_URI`, `JWT_SECRET` and `GEMINI_API_KEY` are used by backend features. Keep all real values private.
- `VITE_API_URL` and `VITE_SOCKET_URL` configure the frontend API and real-time endpoints.
- AI review limits are configurable through `AI_REVIEW_MAX_FILE_SIZE_KB` and `AI_REVIEW_MAX_LINES`; current defaults are 50 KB and 400 lines per file.
- Do not run destructive database or upload cleanup commands against non-test data.

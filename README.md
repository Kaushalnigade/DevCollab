# DevCollab

DevCollab is a full-stack collaboration workspace for software teams. It brings project organization, source-file reviews, team discussion and AI-assisted code analysis into one application. It is being developed as a software engineering portfolio project.

## Why DevCollab

Code review work is often spread across project tools, file sharing and team conversations. DevCollab groups projects and teams with review files, feedback and activity so collaborators can follow a review in one place. Gemini analysis adds an automated review pass alongside human feedback.

## Implemented features

- Email-first registration, one-time verification for existing users, and JWT-protected REST and Socket.IO access.
- Password recovery and verified email changes with account-wide session revocation.
- Teams, membership, invitations and projects that can be shared across multiple teams.
- Source-file uploads with project-access checks and authorized file retrieval and deletion.
- Manual code reviews, review status updates, comments and review activity.
- Permission-scoped Analytics with review trends, AI findings, contributor activity and date, team and project filters.
- Gemini-powered code analysis, configurable per-file AI review limits and saved AI review history.
- Persistent notifications and real-time collaboration events through Socket.IO.
- Workspace search and profile management.

## Technology stack

- **Frontend:** React, Vite, React Router, Axios, Tailwind CSS and Socket.IO Client.
- **Backend:** Node.js, Express and Mongoose.
- **Database:** MongoDB.
- **AI review:** Google Gemini through the Google GenAI SDK.
- **Email:** Nodemailer with Gmail SMTP for verification codes and account security notices when enabled.
- **Testing:** Node.js test runner, Supertest, a temporary MongoDB replica set, mocked email and Gemini, and isolated Chrome tests.

## Architecture overview

```text
React browser app
  ├── REST requests with JWT ──> Express API ──> Mongoose ──> MongoDB
  ├── Socket.IO connection ────> authenticated collaboration events
  └── source file upload ──────> backend local upload storage

Express AI review service ─────> Google Gemini API
```

The API applies authentication and resource-access checks to protected operations. Uploaded source files are stored on the backend filesystem in the current implementation. Gemini is called by the AI review flow; automated tests use a mock instead of the live service.

## Run locally

### Prerequisites

- Node.js and npm.
- A MongoDB deployment reachable by the backend. Account deletion and verified account changes require transaction support, such as a replica set.
- A Gemini API key for AI review functionality. Authentication can run without it.

### Backend

In PowerShell, from the repository root:

```powershell
cd backend
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Edit `backend/.env` locally and set the required values. Then start the API:

```powershell
npm start
```

The backend listens on port `5000` by default. Configure these variables in `backend/.env`:

| Variable                                                                | Purpose                                                                                                 |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `MONGODB_URI`                                                           | MongoDB connection URI. Use a transaction-capable deployment.                                           |
| `JWT_SECRET`                                                            | Private random signing secret of at least 32 UTF-8 bytes.                                               |
| `GEMINI_API_KEY`                                                        | Required when using Gemini code review.                                                                 |
| `PORT`                                                                  | Optional HTTP port; defaults to `5000`.                                                                 |
| `CLIENT_ORIGINS`                                                        | Optional comma-separated browser origins; defaults to the local Vite URL.                               |
| `AI_REVIEW_MAX_FILE_SIZE_KB`                                            | Optional per-file AI review size limit; default is `50`.                                                |
| `AI_REVIEW_MAX_LINES`                                                   | Optional per-file AI review line limit; default is `400`.                                               |
| `EMAIL_VERIFICATION_ENABLED`                                            | Enables email-first registration and verification enforcement. Defaults to `false`.                     |
| `ACCOUNT_MANAGEMENT_ENABLED`                                            | Enables password recovery and verified email changes. Requires email verification. Defaults to `false`. |
| `OTP_HMAC_SECRET`                                                       | Separate random secret of at least 32 UTF-8 bytes, required for OTP.                                    |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_APP_PASSWORD`, `SMTP_FROM` | Required when email verification is enabled. The deployment uses Gmail STARTTLS on port 587.            |

Keep credentials out of commits, examples, issues and logs. For activation, database indexes, existing accounts and rollback, use the [Atlas activation guide](docs/AUTH_ATLAS_ACTIVATION.md). See [authentication security](docs/AUTH_SECURITY.md) for JWT, proxy and rate-limit settings.

### Frontend

Open a second PowerShell terminal at the repository root:

```powershell
cd frontend
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
npm run dev
```

The local frontend defaults to the API at `http://localhost:5000/api` and Socket.IO at `http://localhost:5000`. `VITE_API_URL` and `VITE_SOCKET_URL` in `frontend/.env` can override those addresses.

## Deployment

Use the [production deployment guide](docs/DEPLOYMENT.md) for HTTPS, Atlas permissions and verified rollback. Production requires an existing, writable persistent `UPLOAD_DIRECTORY`. Bind the backend to `HOST=127.0.0.1` behind the local reverse proxy. Use `GET /healthz` to check backend connectivity to MongoDB.

## Tests and code quality

Run backend unit tests:

```powershell
cd backend
npm test
```

Run the backend integration and isolated infrastructure suites (the exact package script):

```powershell
npm run test:integration
```

Run only the authentication integration suite:

```powershell
npm run test:integration:auth
```

The integration harness creates a temporary local MongoDB replica set, synthetic users and temporary upload storage. It uses mocked email and Gemini and cleans up its test data. For end-to-end browser testing, see the [isolated Chrome command](docs/AUTH_EMAIL_VERIFICATION.md#automated-browser-check).

Run frontend tests, lint and production build:

```powershell
cd ..\frontend
npm test
npm run lint
npm run build
```

From the repository root, check formatting and whitespace:

```powershell
cd ..
npm run format:check
git diff --check
```

`npm run format` applies the configured Prettier formatting to supported files.

## Dependency security note

Backend and frontend currently pin the transitive `ws` package used by Engine.IO Client to `8.23.1` through an npm override. This is a temporary security workaround; see the [development guide](docs/DEVELOPMENT.md#dependency-security-override) for its scope and maintenance note.

## Project status and limitations

The core workspace is implemented. Before public deployment, verify live password recovery and email change with controlled inboxes, host-level upload persistence, SMTP and Gemini connectivity, and Atlas query performance. Users who lose access to their registered inbox need a separately approved recovery process. Run one backend process with persistent storage. See [account management](docs/ACCOUNT_MANAGEMENT.md) for delivery and recovery limitations.

Project records report that `frontend/src/assets/developer-hardware.jpg` was generated for DevCollab through Lovable, but individual redistribution rights have not been independently verified. See [asset provenance](docs/ASSET_PROVENANCE.md) for the recorded origin and verification details. The repository does not currently include a project license.

For opt-in Gemini, Socket.IO and SMTP diagnostics, see [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

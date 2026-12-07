# DevCollab

DevCollab is a web workspace for developers to organize teams and projects, request code reviews, collaborate on review discussions, and receive AI-assisted code feedback.

## Features

- JWT-based account registration and login
- Teams, team membership, invitations, and project management
- Projects shared across teams
- Source file uploads and manual code reviews
- Gemini-powered AI code review and review history
- Review comments, activities, notifications, and search
- Real-time collaboration and notifications using Socket.IO
- Configurable AI review file-size and line-count limits

## Technology

- **Frontend:** React, Vite, React Router, Axios, Tailwind CSS, Socket.IO client
- **Backend:** Node.js, Express, MongoDB with Mongoose, Socket.IO
- **AI reviews:** Google Gemini SDK

## Project structure

```text
DevCollab/
├── package.json                 # Shared formatting tools
├── backend/
│   ├── server.js
│   ├── config/
│   ├── controllers/
│   ├── middleware/
│   ├── models/
│   ├── routes/
│   ├── services/
│   ├── socket/
│   ├── utils/
│   ├── tests/                   # Automated backend tests
│   └── scripts/manual/          # Opt-in diagnostics
└── frontend/
    ├── public/
    └── src/
        ├── assets/
        ├── components/
        ├── context/
        ├── hooks/
        ├── layouts/
        ├── pages/
        ├── services/
        └── utils/
```

## Local setup

Use separate terminals for the backend and frontend. Node.js and npm must be installed.

### Backend

```powershell
cd backend
npm install
Copy-Item .env.example .env
```

Fill in the required values in backend/.env, then start the server:

```powershell
npm start
```

### Frontend

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

The frontend reads VITE_API_URL for its API base and VITE_SOCKET_URL for its Socket.IO endpoint. Configure these in frontend/.env if the local defaults do not match your backend address.

## Backend environment variables

The backend reads these names from backend/.env:

| Variable                   | Purpose                                                |
| -------------------------- | ------------------------------------------------------ |
| PORT                       | HTTP server port; defaults to 5000.                    |
| CLIENT_ORIGINS             | Comma-separated allowed browser origins.               |
| MONGODB_URI                | MongoDB connection URI.                                |
| JWT_SECRET                 | Secret used to sign and verify authentication tokens.  |
| GEMINI_API_KEY             | Credential for the existing Gemini review integration. |
| AI_REVIEW_MAX_FILE_SIZE_KB | Maximum file size accepted for AI review.              |
| AI_REVIEW_MAX_LINES        | Maximum line count accepted for AI review.             |

Use the provided .env.example files as templates. Keep real .env files local and never commit them.

## Tests and checks

Run backend automated tests:

```powershell
cd backend
npm test
```

Run frontend automated tests, lint, and production build:

```powershell
cd frontend
npm test
npm run lint
npm run build
```

Run formatting checks from the repository root:

```powershell
npm run format:check
```

Format supported source and documentation files:

```powershell
npm run format
```

## Dependency security note

The backend and frontend use a scoped npm override to pin the `ws` dependency of `engine.io-client` to version `8.23.1`.

This temporary override addresses the WebSocket security vulnerability (GHSA-37g9-w4hg-h9qr) without downgrading Socket.IO.

The override is outside the upstream dependency range and should be reviewed and removed when an official compatible Engine.IO Client release includes a patched version of `ws`.

## Manual diagnostics

Manual diagnostics are opt-in and are not part of server startup or automated tests.

The AI diagnostic calls Gemini and may use API quota. Run it only when intended:

```powershell
cd backend
node scripts/manual/testReview.js [source-file]
```

The Socket.IO diagnostic requires runtime values in the shell or backend/.env: TEST_SOCKET_URL, TEST_AUTH_TOKEN, and TEST_PROJECT_ID. TEST_REVIEW_ID is optional.

```powershell
node scripts/manual/testSocket.js
```

DevCollab is a project under development; this README does not claim that it is deployed.

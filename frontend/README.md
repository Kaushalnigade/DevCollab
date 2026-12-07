# DevCollab frontend

The React and Vite client for DevCollab.

## Setup

From this directory, install dependencies and start the development server:

```powershell
npm install
Copy-Item .env.example .env
npm run dev
```

Set VITE_API_URL and VITE_SOCKET_URL in .env when the backend is not using the frontend defaults.

## Checks

```powershell
npm run lint
npm run build
node --test
```

For full-stack setup, environment variables, backend commands, and formatting instructions, see the [root README](../README.md).

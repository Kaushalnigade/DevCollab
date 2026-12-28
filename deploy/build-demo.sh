#!/usr/bin/env bash
set -euo pipefail

# Use a fresh Git archive outside the repository.
if [[ -e .git || ! -f frontend/vite.config.js || ! -f backend/package-lock.json ]]; then
    echo "Run from a fresh release staging directory extracted from Git." >&2
    exit 1
fi

for local_path in backend/.env frontend/.env frontend/.env.local frontend/.env.production frontend/.env.production.local backend/uploads frontend/dist; do
    if [[ -e "$local_path" ]]; then
        echo "Release staging is not clean: $local_path" >&2
        exit 1
    fi
done

# The original and the replacement must stay distinct.
original_hash=91cad9e303e228f11c9442ac74c93ce203f7c47baf9760383ec65f5a02168073
artwork=frontend/src/assets/developer-hardware.jpg
printf '%s  %s\n' "$original_hash" "$artwork" | sha256sum --check --status
if cmp --silent deploy/demo-background.jpg "$artwork"; then
    echo "Demo artwork matches the unlicensed source asset." >&2
    exit 1
fi
cp deploy/demo-background.jpg "$artwork"

npm --prefix backend ci --omit=dev --no-fund
npm --prefix frontend ci --no-fund
VITE_API_URL=/api VITE_SOCKET_URL= npm --prefix frontend run build

if find frontend/dist -type f -exec sha256sum {} + | grep -F "$original_hash" > /dev/null; then
    echo "The original image is present in the demo output." >&2
    exit 1
fi

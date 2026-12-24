#!/usr/bin/env bash
# Prepares a trial portal with demo data in GitHub Codespaces (no real customer data, no keys).
set -e
if [ ! -f .env.local ]; then
  {
    echo "DEMO_MODE=true"
    echo "SESSION_SECRET=$(node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))")"
    echo "PUBLIC_APP_URL=${CODESPACE_NAME:+https://$CODESPACE_NAME-3000.app.github.dev}"
  } | sed 's#^PUBLIC_APP_URL=$#PUBLIC_APP_URL=http://localhost:3000#' > .env.local
fi
npm ci
npm run build

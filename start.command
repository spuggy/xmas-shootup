#!/bin/bash
# Double-click this on the host Mac to start Xmas Shootup.
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js isn't installed. Get the LTS version from https://nodejs.org and try again."
  read -r -p "Press Enter to close."
  exit 1
fi
[ -d node_modules ] || npm install --no-audit --no-fund
node server.js "$@"

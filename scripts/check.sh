#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

for file in background.js background/*.js sidepanel*.js injected/*.js plugin/server.js plugin/v2/*.js scripts/*.mjs scripts/lib/*.mjs; do
  node --check "$file"
done

for suite in send-loss-proof done-replay done-ui selection-hierarchy; do
  node "scripts/verify-$suite.mjs"
done

#!/usr/bin/env sh
# Recompiles the committed test bundles after a compiler or normalizer change.
# The salt is the public test salt; never use it for a deployment.
set -eu
SALT=0123456789abcdef0123456789abcdef
OUT=apps/server/test/fixtures/worlds
pnpm --filter @iz/schema --filter @iz/runtime --filter @iz/services --filter @iz/compiler build >/dev/null
node packages/compiler/dist/cli.js build packages/compiler/test/fixtures/valid-world --out "$OUT" --salt "$SALT"
node packages/compiler/dist/cli.js build worlds/tutorial --out "$OUT" --salt "$SALT"
node packages/compiler/dist/cli.js build worlds/last-release --out "$OUT" --salt "$SALT"
rm -f "$OUT/report.json"
cp "$OUT/fixture@0.1.0.json" packages/services/test/fixtures/fixture@0.1.0.json
echo "fixtures refreshed"

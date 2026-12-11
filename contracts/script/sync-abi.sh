#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONTRACTS_DIR="$(dirname "$SCRIPT_DIR")"
ROOT_DIR="$(dirname "$CONTRACTS_DIR")"
ABI_DIR="$ROOT_DIR/frontend/lib/abi"

mkdir -p "$ABI_DIR"

node -e '
const fs = require("fs");
const path = require("path");
const outDir = process.argv[1];
const abiDir = process.argv[2];

for (const name of ["TokenVesting", "MockToken"]) {
  const artifact = JSON.parse(fs.readFileSync(path.join(outDir, `${name}.sol`, `${name}.json`), "utf8"));
  fs.writeFileSync(path.join(abiDir, `${name}.json`), JSON.stringify(artifact.abi, null, 2) + "\n");
  console.log(`Synced ${name}.json -> ${path.relative(process.cwd(), path.join(abiDir, `${name}.json`))}`);
}
' "$CONTRACTS_DIR/out" "$ABI_DIR"

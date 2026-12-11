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

const targets = [
  { contract: "TokenVesting", file: "tokenVesting.ts", exportName: "tokenVestingAbi" },
  { contract: "MockToken", file: "mockToken.ts", exportName: "mockTokenAbi" },
];

for (const { contract, file, exportName } of targets) {
  const artifact = JSON.parse(
    fs.readFileSync(path.join(outDir, `${contract}.sol`, `${contract}.json`), "utf8")
  );
  const content = `export const ${exportName} = ${JSON.stringify(artifact.abi, null, 2)} as const;\n`;
  fs.writeFileSync(path.join(abiDir, file), content);
  console.log(`Synced ${contract} -> ${path.relative(process.cwd(), path.join(abiDir, file))}`);
}
' "$CONTRACTS_DIR/out" "$ABI_DIR"

#!/usr/bin/env bash
# MVP gate (PRODUCT_PLAN §5): lockfiles must not change, everything must be green.
set -euo pipefail
cd "$(dirname "$0")/.."
pnpm install --frozen-lockfile
cargo clippy --workspace --all-targets --locked -- -D warnings
cargo test --workspace --locked
pnpm vitest run
pnpm build

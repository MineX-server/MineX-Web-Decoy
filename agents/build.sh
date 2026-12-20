#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
: "${HORIZON_SRC:?Point HORIZON_SRC at the Horizon checkout for Java 26.3}"
dir="$(cd "$HORIZON_SRC" && pwd -P)"
test -f "$dir/crates/horizon-protocol/Cargo.toml"
scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT
ln -s "$PWD/src" "$scratch/src"
while IFS= read -r line; do
  printf '%s\n' "${line//@HORIZON@/$dir}"
done < Cargo.toml.in > "$scratch/Cargo.toml"
if [[ -f Cargo.lock ]]; then cp Cargo.lock "$scratch/"; else cp "$dir/Cargo.lock" "$scratch/"; fi
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$scratch/target}"
cargo build --release --locked --manifest-path "$scratch/Cargo.toml" "$@"
cargo test --release --locked --manifest-path "$scratch/Cargo.toml" "$@"
dest="${MX_BIN:-./mx-agents}"
install -m 755 "$CARGO_TARGET_DIR/release/mx-agents" "$dest.new"
mv -f "$dest.new" "$dest"

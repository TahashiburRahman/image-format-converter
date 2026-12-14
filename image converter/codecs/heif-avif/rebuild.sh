#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
# Requires Rust 1.100.1 + wasm32-unknown-unknown and wasm-bindgen CLI 0.2.129.
export RUSTFLAGS="-C target-feature=+simd128"
cargo +1.100.1 build --locked --release --target wasm32-unknown-unknown
wasm-bindgen --target web --out-dir ../../src/vendor target/wasm32-unknown-unknown/release/localconvert_codec.wasm

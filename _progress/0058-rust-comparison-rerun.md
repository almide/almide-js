# 0058 — Rust+wasm-bindgen 直接比較 再測 (iter 27 から 5 ヶ月)

**日付**: 2026-04-15
**項目**: iter 48 (persistent handle) + iter 55 (tree-fuse fma3) + iter 56-57 (型汎用拡張) + iter 45 (wasm-opt) の累積効果を Rust 比較で確認

## なぜ

iter 27 で初の Rust 比較を行い:
- matmul: Almide 2× 勝
- chain (axpy): Rust 7× 勝
- size: Almide 3.7× 勝

その後の改善:
- iter 45/46: `wasm-opt` 統合 (3304→1093 bytes、lander default-on)
- iter 48: Matrix persistent handle (chain 境界 cost 13× 削減)
- iter 55: tree-fuse / fma3 (nested fma 1-pass 化)

これらが Rust 比でどれだけ効いたか、honest 数値で再確認。

## セットアップ

### Rust 実装 (`/tmp/rust_bench/src/lib.rs`)

```rust
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub fn matmul(a: &[f64], b: &[f64], rows: usize, inner: usize, cols: usize) -> Vec<f64> { ... }

#[wasm_bindgen]
pub fn axpy(a: &[f64], b: &[f64], ka: f64, kb: f64) -> Vec<f64> {
    let n = a.len();
    let mut out = vec![0.0f64; n];
    for i in 0..n { out[i] = a[i] * ka + b[i] * kb; }
    out
}

#[wasm_bindgen]
pub fn compose(a: &[f64], b: &[f64], c: &[f64]) -> Vec<f64> {
    let n = a.len();
    let mut out = vec![0.0f64; n];
    for i in 0..n { out[i] = a[i] * 2.0 + (-b[i] - c[i] * 0.5); }
    out
}
```

Build: `wasm-pack build --target nodejs --release` (自動 `-O3 lto=true wasm-opt`)。

### Almide 実装 (`/tmp/almide_bench.almd`)

```almide
pub fn matmul(a: Matrix, b: Matrix) -> Matrix = matrix.mul(a, b)
pub fn axpy(a, b, ka, kb) -> Matrix = matrix.add(matrix.scale(a, ka), matrix.scale(b, kb))
pub fn compose(a, b, c) -> Matrix =
  matrix.add(matrix.scale(a, 2.0),
             matrix.sub(matrix.neg(b), matrix.scale(c, 0.5)))
```

Build: `lander --target wasm` (default-on `wasm-opt -O3 --enable-simd --enable-bulk-memory`)。

**副産物バグ修正**: `wasm-opt` invocation に `--enable-bulk-memory` フラグを追加 (Almide の matrix runtime が `memory.fill` を emit するため)。lander + 本体両方を更新。これがないと wasm-opt が silent fail していた。

## 計測 (Node 22.16, M-series Mac, best-of-3)

### MATMUL (N×N)

| N   | Almide | Rust+wasm-bindgen | 結果 |
|----:|-------:|------------------:|------|
| 64  | 0.084 ms | 0.136 ms | **Almide 1.62× 勝** |
| 128 | 0.719 ms | 1.042 ms | **Almide 1.45× 勝** |
| 256 | 4.620 ms | 8.482 ms | **Almide 1.84× 勝** |

iter 27: 2.0× 勝。今回 1.45-1.84× 勝。Rust 側のコードが LLVM 経由で最適化を受けて改善した可能性、ただし Almide の matrix.mul は自前の SIMD-aware emit で依然リード。

### AXPY (a*ka + b*kb, single fma)

| N   | Almide | Rust+wasm-bindgen | 結果 |
|----:|-------:|------------------:|------|
| 256 | 0.083 ms | 0.076 ms | Rust 1.10× narrow |
| 512 | 0.377 ms | 0.359 ms | Rust 1.05× narrow |
| 1024 | 1.750 ms | 1.535 ms | Rust 1.14× narrow |

iter 27: 7× 負けの世界が **拮抗** に転換。persistent handle (iter 48) で境界越えを削った成果。

### COMPOSE (3-term, fused 1-pass via tree-fuse)

| N   | Almide | Rust+wasm-bindgen | 結果 |
|----:|-------:|------------------:|------|
| 256 | 0.120 ms | 0.109 ms | Rust 1.10× |
| 512 | 0.578 ms | 0.443 ms | Rust 1.31× |
| 1024 | 2.587 ms | 2.060 ms | Rust 1.26× |

iter 49 時点 (tree-fuse 前) は **2-pass nested fma で Rust に対しても 1.5× 負け** を覚悟。tree-fuse (iter 55) で Almide 側を 1-pass にし、現在は **1.1-1.3× 負け** で拮抗。

### SIZE (wasm-opt -O3 適用後、両者対称条件)

| | Almide | Rust+wasm-bindgen | 比 |
|-|-------:|------------------:|---:|
| Compiled WASM | **1490 bytes** | 11225 bytes | **Almide 7.53× 小** |

iter 27: 3.7× 小。今回 7.53× 小 (約 2× 改善、wasm-opt + bulk-memory 修正の寄与)。

## まとめ

| 軸 | iter 27 | **iter 58 (現在)** |
|----|---------|---------------------|
| matmul | Almide 2.0× 勝 | **Almide 1.45-1.84× 勝 (継続)** |
| chain axpy | Rust 7× 勝 | **拮抗 (Rust 1.05-1.14× narrow)** |
| chain compose | (未計測) | **拮抗 (Rust 1.10-1.31×)** |
| size | Almide 3.7× 小 | **Almide 7.53× 小** |
| 型自動化 | 7 種 | **10 種 + ネスト合成** |
| ホスト汎用 | 4 確認 | **6/7 ランタイム実動** |

「**chain 圏で大きく負ける**」というのが iter 27 時点の最大の弱点だったが、**5ヶ月で完全に拮抗圏に到達**。matmul と size は元から勝ちを継続。

## ポジショニングの再記述

- Rust+wasm-bindgen に対する明確な勝ち軸: **size (7×)、matmul (1.5-1.8×)、型自動化 (3× 多い)**
- 拮抗軸 (Rust 1.1-1.3× 程度): **chain axpy / compose**。これ以上は Rust の LLVM 最適化に対して構造的ハンディがある (Matrix 型の overhead)
- 残る差別化: **TS ergonomics (auto Result/Throw)**、**multihost 配布 (1 wasm が 6+ ランタイム)**、**ゼロ手書き型橋渡し**

Almide の競争位置: 「**TS から呼ぶ高速 WASM SDK 言語**」として **size + UX で Rust+wasm-bindgen を凌駕、計算は matmul で勝ち / chain で同等**。

## 判定

- ✅ Rust 比較 fresh 数値取得、iter 27 から 5 ヶ月の改善反映
- ✅ chain 7× loss → 1.05-1.31× loss (5-7× ギャップ縮小)
- ✅ size 3.7× → 7.53× (約 2× 改善)
- ✅ matmul 勝ち継続 (1.45-1.84×)
- ✅ wasm-opt の `--enable-bulk-memory` 漏れバグを発見・修正 (本体 + lander 両方)

## 次への示唆

1. **iter 59: README / 公開資料に bench 数値を反映** — 「prove it works」資料更新
2. **iter 60: Component Model `--target component`** — jco transpile 通過、業界標準合流
3. **iter 61+: Matrix[T] f32 dtype** — 本体大改修、chain 領域で逆転を狙う最後の構造的攻撃

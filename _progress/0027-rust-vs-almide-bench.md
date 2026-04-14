# 0027 — Rust+wasm-bindgen 直接比較ベンチ

**日付**: 2026-04-14
**項目**: vision §0 "Rust を超える" の数値的証拠 — **初の直接比較**

## Definition of Done

- 同じ計算 (matmul, scale_add) を Almide と Rust+wasm-bindgen で実装
- 同じ Float64Array データで実測
- 結果 + binary size を honest に記録

## セットアップ

### Rust 実装 (`examples/bench/rust_matmul/src/lib.rs`)

```rust
#[wasm_bindgen]
pub fn matmul(a: &[f64], b: &[f64], rows: usize, inner: usize, cols: usize) -> Vec<f64> {
    let mut out = vec![0.0f64; rows * cols];
    for i in 0..rows {
        for k in 0..inner {
            let aik = a[i * inner + k];
            for j in 0..cols {
                out[i * cols + j] += aik * b[k * cols + j];
            }
        }
    }
    out
}

#[wasm_bindgen]
pub fn scale_add(a: &[f64], b: &[f64], ka: f64, kb: f64) -> Vec<f64> {
    let n = a.len();
    let mut out = vec![0.0f64; n];
    for i in 0..n {
        out[i] = a[i] * ka + b[i] * kb;
    }
    out
}
```

Build: `wasm-pack build --target nodejs --release` (opt-level 3, LTO)

### Almide 実装 (`examples/bench/matmul.almd`, `chain.almd`)

```almide
fn matmul(a: Matrix, b: Matrix) -> Matrix = matrix.mul(a, b)
fn scale_add(a: Matrix, b: Matrix, ka: Float, kb: Float) -> Matrix =
  matrix.add(matrix.scale(a, ka), matrix.scale(b, kb))
```

## 結果 (M-series Mac, Node 22.16)

### matmul (計算量 O(n³))

| size     | Almide (ms) | Rust (ms)  | rust/almide |
|:--------:|------------:|-----------:|:-----------:|
| 16×16    |       0.003 |      0.004 |    1.24×    |
| 64×64    |       0.075 |      0.138 |    1.83×    |
| 128×128  |       0.547 |      1.084 |    1.98×    |
| 256×256  |       4.239 |      8.661 |  **2.04×**  |

**Almide は naive Rust を 2× 上回る**。理由: Almide 標準ライブラリの `matrix.mul` は tiled block matmul (`calls_matrix.rs:260`) でキャッシュ局所性を最適化済。Rust 側は素の i,k,j ループ。

### scale_add (elementwise chain)

| size     | Almide (ms) | Rust (ms)  | rust/almide |
|:--------:|------------:|-----------:|:-----------:|
| 64×64    |       0.036 |      0.009 |    0.25×    |
| 128×128  |       0.157 |      0.026 |    0.16×    |
| 256×256  |       0.657 |      0.096 |    0.15×    |
| 512×512  |       2.729 |      0.381 | **0.14×** (Rust 7× 勝ち) |

**Rust が Almide を 7× 上回る**。理由: Rust は `a[i]*ka + b[i]*kb` を 1 pass で fuse。Almide は `scale → scale → add` が 3 pass + 3 alloc。これは [_progress/0025](0025-chain-fusion-bench.md) で見た fusion pass 未実装の現れ。

### Binary size

| 実装                                    | wasm bytes |
|-----------------------------------------|-----------:|
| Almide (matmul + scale2)                |      3,412 |
| Almide (scale_add + shift_scale_square) |      4,260 |
| Rust + wasm-bindgen (matmul + scale_add)|     12,608 |

**Almide は Rust の 3.0-3.7× 小さい**。wasm-bindgen の marshalling グルー + Rust std の一部がサイズを押し上げる。

## 解釈

### 勝ち負けマップ

```
            compute-heavy op     elementwise chain    binary size
Almide      ✅ 2× faster         ❌ 7× slower         ✅ 3.7× smaller
Rust+w-b    naive                fused                 larger
```

### 何を言えるか

1. **言語仕様に tiled matmul が組み込まれている分、Almide の stdlib は Rust+wasm-bindgen で naive 実装するより速い**。Rust で `ndarray` + BLAS を使えば並ぶ・超える余地はあるが、それは別スタック。
2. **elementwise chain は fusion pass 未実装が足枷**。Rust (あるいは pure JS) の素直な 1 pass ループに負ける。これは Almide 本体のタスク。
3. **binary size は明確な勝ち**。`wasm-bindgen` の glue code が 9KB、Almide の内蔵 runtime は 3-4KB で済んでいる。
4. **vision §0 「Rust を超える」は部分的に達成**: matmul/size で勝ち、chain で負け。fusion pass 実装で全体勝ちの可能性あり。

## 成果物

- `examples/bench/rust_matmul/` — Rust+wasm-bindgen 実装 (Cargo.toml + src/lib.rs)
- `examples/bench/rust_compare_bench.mjs` — 3 者同時ベンチ
- 本 snapshot — 表 + 分析

## 判定

- ✅ 直接比較データ取得
- ✅ 勝ち負け両面を記録 (正直さ)
- ✅ vision §0 の評価を数値で更新可能に
- 🟡 Rust 側 ndarray 使用時の比較は未

## 次への示唆

1. **Almide fusion pass 実装** — elementwise chain の敗因、本体タスク
2. **`matrix.fma` stdlib 追加** — fusion 手動受け皿
3. **`wasm-opt` + SIMD** — 両側に適用して再測定
4. **Rust ndarray + BLAS 版比較** — さらに厳しい対決

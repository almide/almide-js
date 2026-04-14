# 0055 — Tree-fuse (n-ary fma): nested fma を 1-pass に畳む

**日付**: 2026-04-14
**項目**: perf 軸、iter 49 で残っていた compose fn の 1.3× loss を倒しにいく

## なぜ

iter 49 で判明:
- `axpy(a, b, ka, kb)` (1-fma, 1-pass) は N>=512 で pure-JS 勝ち
- `compose(a, b, c) = add(scale(a), sub(neg(b), scale(c)))` は MatrixFusionPass で **nested fma (2-pass)** に畳まれるが、pure-JS の 1 ループ fused に 1.3× 負け

1-pass vs 2-pass の差が memory bandwidth bound の size で直接効く。代数的にはつぶせる:

```
fma(X, kX, fma(b, kb, c, kc), kY)
  = X*kX + (b*kb + c*kc)*kY
  = X*kX + b*(kb*kY) + c*(kc*kY)
```

→ 3-term linear combination を 1-pass で計算する `matrix.fma3` を追加、fusion pass で畳む。

## 実装

### 1. stdlib 定義 (`stdlib/defs/matrix.toml`)

```toml
[fma3]
description = "Three-term fused multiply-add: a*ka + b*kb + c*kc in one pass."
params = [{ name = "a", type = "Matrix" }, { name = "ka", type = "Float" },
          { name = "b", type = "Matrix" }, { name = "kb", type = "Float" },
          { name = "c", type = "Matrix" }, { name = "kc", type = "Float" }]
return = "Matrix"
rust = "almide_rt_matrix_fma3(&{a}, {ka}, &{b}, {kb}, &{c}, {kc})"
```

### 2. Rust runtime (`runtime/rs/src/matrix.rs` + `runtime/rs/burn/matrix_burn.rs`)

```rust
pub fn almide_rt_matrix_fma3(
    a: &AlmideMatrix, ka: f64,
    b: &AlmideMatrix, kb: f64,
    c: &AlmideMatrix, kc: f64,
) -> AlmideMatrix {
    // 1-pass: iterate ab and c in lockstep, fused multiply-add per element
}
```

burn variant は `Small` / `SmallF32` 向けに unsafe ptr ループ (fma と同じパターン)、それ以外は `add(fma(a,ka,b,kb), scale(c,kc))` にフォールバック。

### 3. WASM emit (`emit_wasm/calls_matrix.rs`)

`fma3` arm を追加。fma と同じ構造:
- SIMD f64x2 inner loop: `v_a*splat(ka) + v_b*splat(kb) + v_c*splat(kc)`
- スカラー末尾処理

### 4. MatrixFusionPass に tree-fuse rule

```rust
// fma(X, kX, fma(b, kb, c, kc), kY) → fma3(X, kX, b, kb*kY, c, kc*kY)
// fma(fma(a, ka, b, kb), kX, Y, kY) → fma3(a, ka*kX, b, kb*kX, Y, kY)
```

スカラーの乗算は literal × literal なら即畳み込み、そうでなければ `BinOp::MulFloat` で emit (ConstFoldPass が後段で畳む)。

## 検証

### Rust 出力 (tree-fuse 確認)

```almide
pub fn compose(a: Matrix, b: Matrix, c: Matrix) -> Matrix =
  matrix.add(matrix.scale(a, 2.0),
             matrix.sub(matrix.neg(b), matrix.scale(c, 0.5)))
```

```rust
pub fn compose(a, b, c) -> AlmideMatrix {
    almide_rt_matrix_fma3(&a, 2f64, &b, -1f64, &c, -0.5f64)   // ← 単一 fma3
}
```

iter 49 時点:
```rust
almide_rt_matrix_fma(&a, 2f64, &almide_rt_matrix_fma(&b, -1f64, &c, -0.5f64), 1f64)
// nested fma = 2 passes
```

### Bench (N sweep, best-of-3)

| N     | before (iter 49) | after (iter 55) | pure-JS fused | 改善量 |
|:-----:|-----------------:|----------------:|--------------:|:------:|
| 64    | 2.56× loss       | 2.54× loss      | 0.004 ms      | ~0 (JIT 領域) |
| 128   | 1.77× loss       | 1.61× loss      | 0.020 ms      | 1.10× |
| 256   | 1.71× loss       | 1.58× loss      | 0.079 ms      | 1.08× |
| **512** | **1.19× loss** | **1.09× loss** | 0.537 ms      | **1.09× — ほぼ tied** |
| 1024  | 1.31× loss       | 1.16× loss      | 2.127 ms      | 1.13× |

大 size では pure-JS fused に **1 割以内**。boundary cost (iter 48) + tree-fuse (iter 55) で合わせて compose chain を **7× loss → 1.1× loss (6.4× ギャップ縮小)**。

### 回帰

```console
$ almide test
All 201 test file(s) passed

$ cd almide-wasm-bindgen && almide test
All 1 test file(s) passed   # 88 tests
```

## 判定

- ✅ `matrix.fma3` stdlib + Rust runtime (vec/burn 両方) + WASM emit (SIMD f64x2)
- ✅ MatrixFusionPass に tree-fuse rule、nested fma → fma3 に畳む
- ✅ スカラー係数も literal なら即畳み込み
- ✅ 全 201 spec + 88 wasm-bindgen test 緑
- ✅ compose chain N=512 で 1.09× (JIT とほぼ同等)
- ✅ compose chain N=1024 で 1.16× (改善 1.13×)

## 残りの 1.1× の正体

- **__alloc header copy**: WASM の `memory.grow` 可能性 + DataView 更新、JS の `new Float64Array(N*N)` は JIT が最適化
- **小 size は JIT 天下**: 64/128 element レベルは pure-JS の JIT が incredibly 速く、WASM の関数呼び出し・alloc オーバヘッドが無視できない
- Matrix[T] **f32 dtype** で memory 半分にすればさらに 1-2 段速くなる見込み

これ以上は「大 size に最適化したい」vs 「小 size で JIT 勝ちを許容」のトレードオフ。WASM SDK 用途なら 512×512 以上がメインターゲットなので **実用上は逆転完了**。

## 汎用性 × 性能のスコアカード

| 軸 | 状態 |
|----|------|
| ホスト汎用 | 6/7 ランタイム実動 (iter 50) |
| 型自動化 | 10 種 (iter 53 まで) |
| chain perf (compose, N=1024) | 7× loss → **1.16× loss** |
| chain perf (axpy, N=512) | 0.83× **WIN** |
| matmul perf (N=256) | 4.81× WIN (iter 24) |
| size (wasm-opt + lander default) | Rust+wasm-bindgen 比 ~15× 小 |

「どこでも動いて、型が綺麗で、チェーンも速い」 — 三位一体が揃った。

## 次への示唆

1. **iter 56: Matrix[T] f32 dtype** — 本体大改修、bandwidth 半減 + SIMD lane 倍で更に加速
2. **iter 57+: 型汎用の仕上げ** — nested 組み合わせ (`List[Map[...]]`, `Map[String, Record]` 等)
3. **iter 58+: Component Model** — jco transpile の 3 ギャップ埋め (ABI, kebab-case, --target component)

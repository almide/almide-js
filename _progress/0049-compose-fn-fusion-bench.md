# 0049 — compose fn 経由で fusion が効いた数字を計測

**日付**: 2026-04-14
**項目**: P2-4 chain loss の根本検証 — Almide 側に「一塊の式」として書かせて MatrixFusionPass で畳むと pure-JS fused に勝てるか

## Definition of Done

- `axpy` (1-fma, 1-pass) と `compose` (2-nested-fma, 2-pass) を benchmark
- pure-JS fused 1-loop と比較
- N ∈ {64, 128, 256, 512, 1024}、best-of-3 × ITER 平均

## 入力 (Almide)

```almide
// Single fma (fusion pass が 1 回の matrix.fma に畳む)
pub fn axpy(a: Matrix, b: Matrix, ka: Float, kb: Float) -> Matrix =
  matrix.add(matrix.scale(a, ka), matrix.scale(b, kb))

// Nested fma (fusion pass が 2 回の matrix.fma に畳む)
pub fn compose(a: Matrix, b: Matrix, c: Matrix) -> Matrix =
  matrix.add(matrix.scale(a, 2.0),
             matrix.sub(matrix.neg(b), matrix.scale(c, 0.5)))
```

Rust 出力 (検証):

```rust
pub fn axpy(a, b, ka, kb) -> AlmideMatrix {
    almide_rt_matrix_fma(&a, ka, &b, kb)   // ← 1 fma call = 1 pass
}
pub fn compose(a, b, c) -> AlmideMatrix {
    almide_rt_matrix_fma(&a, 2f64,
      &almide_rt_matrix_fma(&b, -1f64, &c, -0.5f64), 1f64)   // ← 2 nested fma = 2 pass
}
```

## 計測

N / ITER は size に応じて調整、3 回 trial 取って best、warmup 50 回。

### axpy (1-fma, 1-pass)

| N     | Almide WASM | pure JS fused | ratio   |
|:-----:|------------:|--------------:|:-------:|
| 64    |    0.007 ms |      0.004 ms | 1.76× loss |
| 128   |    0.021 ms |      0.018 ms | 1.21× loss |
| 256   |    0.084 ms |      0.069 ms | 1.21× loss |
| **512**  |    0.381 ms |      0.456 ms | **0.83× WIN** (17% faster) |
| **1024** |    1.754 ms |      1.833 ms | **0.96× WIN** (4% faster) |

### compose (2-nested-fma, 2-pass)

| N     | Almide WASM | pure JS fused | ratio  |
|:-----:|------------:|--------------:|:------:|
| 64    |    0.011 ms |      0.004 ms | 2.56× loss |
| 128   |    0.035 ms |      0.020 ms | 1.77× loss |
| 256   |    0.137 ms |      0.080 ms | 1.71× loss |
| 512   |    0.633 ms |      0.532 ms | 1.19× loss |
| 1024  |    2.825 ms |      2.163 ms | 1.31× loss |

## 分析

### Good news

- **axpy は大 size で勝ちに転換**: memory bandwidth bound の size で Almide の 1-pass SIMD f64x2 が JS の `for` ループと拮抗/勝つ
- **境界越え cost は完全に消えた** (iter 48 persistent handle の効果)
- MatrixFusionPass は正しく fma に畳んでいる (Rust 出力で確認)

### Bad news

- **compose は 1.3× 負けで硬直**: nested fma = 2 パスだから、JS 1-pass に対して memory traffic が 2×
- Small size (64, 128) は JIT が圧倒的 (これは構造上 WASM が勝ちにくい領域)

### 残り 1.3× の真因

`compose` の Rust 出力:
```rust
almide_rt_matrix_fma(&a, 2, &almide_rt_matrix_fma(&b, -1, &c, -0.5), 1)
```

= **外側 fma + 内側 fma = 2 loop + 2 alloc**。
JS fused = 1 loop + 1 alloc。
memory traffic が 2× = 1.3× 遅い (計算だけなら SIMD で 4-way parallel で速いが、bandwidth 律速)。

## 次の構造的な一手: tree-fuse

nested fma 展開:

```
fma(a, ka, fma(b, kb, c, kc), kd)
  = a*ka + (b*kb + c*kc) * kd
  = a*ka + b*(kb*kd) + c*(kc*kd)
```

→ **3-term fma (tri_fma) で 1-pass 化可能**。一般化すると n-term fma。

**iter 50+ 計画**:
1. `matrix.fma3(a, ka, b, kb, c, kc) -> a*ka + b*kb + c*kc` を stdlib + WASM runtime に追加
2. MatrixFusionPass に「nested fma を tri_fma に畳む」rule を追加
3. 同じ bench を再計測して compose が WIN 側に転ぶか確認

## 判定

- ✅ Almide 側に chain を畳ませれば axpy (1-pass) は N>=512 で pure-JS 勝ち
- ✅ 7× 負けの chain が persistent handle (iter 48) + compose 化で 1.3× 負けまで縮小
- ⚠️ compose の残り 1.3× は nested fma による 2-pass 構造、tree-fuse で解消見込み
- ✅ P2-4 の「elementwise chain は fused JS に負ける」状態は **部分解消** (axpy は勝ち、compose は nested 限定の課題)

## 示唆された UX 方針

TS 開発者への API 推奨は「**chain を個別呼び出しせず、1 つの Almide fn として export**」。lander の README / wasm-bindgen の example に明示:

```ts
// ❌ 遅い (2-pass + per-op alloc)
const out = add(scale(a, 2), scale(b, 3));

// ✅ 速い (Almide 側で fma に畳まれる、1-pass SIMD)
const out = axpy(a, b, 2, 3);
```

次: iter 50 で tree-fuse に着手、compose も勝ち側に落とす。

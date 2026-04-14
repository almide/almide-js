# 0041 — `MatrixFusionPass` 拡張: sub / 片側 scale / neg

**日付**: 2026-04-14
**項目**: vision §0 chain 系の fma 化対象を広げる

## 動機

iter 40 で `add(scale(a), scale(b)) → fma(a, ka, b, kb)` の自動書換は入った。
だが現実コードでは:
- `sub` が出る (差分計算、勾配)
- 片側だけ scale (`add(scale(a, k), b)` で 1 倍を陽に書かない)
- `neg` が出る (`sub(a, neg(b))`、`add(a, neg(b))`)

これらも **同じ 1-pass FMA に潰せる**。

## 拡張仕様

新ヘルパ `extract_scaled(expr)`:
- `matrix.scale(m, k)` → `(m, k)`
- `matrix.neg(m)`      → `(m, -1.0)`
- それ以外 (生 matrix) → `(expr, 1.0)`

検出ロジック:
- `matrix.add(X, Y)` または `matrix.sub(X, Y)` で
- **少なくとも片方が scale または neg** の場合のみ:
  - `(a, ka) = extract_scaled(X)`
  - `(b, kb_raw) = extract_scaled(Y)`
  - sub なら `kb = kb_raw * -1`
  - → `matrix.fma(a, ka, b, kb)` に書換
- 両方とも生 matrix の `add` は **fma 化しない** (mul を 2 個増やすだけで損)

## 検証

```almide
fn add_chain(a, b, ka, kb)   = matrix.add(matrix.scale(a, ka), matrix.scale(b, kb))
fn sub_chain(a, b, ka, kb)   = matrix.sub(matrix.scale(a, ka), matrix.scale(b, kb))
fn add_lhs(a, b, ka)         = matrix.add(matrix.scale(a, ka), b)
fn sub_neg(a, b)             = matrix.sub(a, matrix.neg(b))
fn plain_add(a, b)           = matrix.add(a, b)   // NOT fused
```

生成 Rust:
```rust
pub fn add_chain(a, b, ka, kb) -> AlmideMatrix {
    almide_rt_matrix_fma(&a, ka, &b, kb)         // ✓
}
pub fn sub_chain(a, b, ka, kb) -> AlmideMatrix {
    almide_rt_matrix_fma(&a, ka, &b, (kb * -1f64))   // ✓ kb negated
}
pub fn add_lhs(a, b, ka) -> AlmideMatrix {
    almide_rt_matrix_fma(&a, ka, &b, 1f64)        // ✓ 片側 1.0 補完
}
pub fn sub_neg(a, b) -> AlmideMatrix {
    almide_rt_matrix_fma(&a, 1f64, &b, (-1f64 * -1f64))  // ✓ neg×sub = +1
}
pub fn plain_add(a, b) -> AlmideMatrix {
    almide_rt_matrix_add(&a, &b)                  // ✓ fuse 適用外、add のまま
}
```

実行値 (`a=[[1,2],[3,4]], b=[[10,20],[30,40]]`):
- `add_chain(2, 1)[0,0]` = `1*2 + 10` = **12.0** ✓
- `sub_chain(2, 1)[0,0]` = `1*2 - 10` = **-8.0** ✓
- `add_lhs(3)[1,1]`      = `4*3 + 40` = **52.0** ✓
- `sub_neg[1,1]`         = `4 - (-40)` = **44.0** ✓
- `plain_add[0,0]`       = `1 + 10`   = **11.0** ✓

```console
$ almide test
All 201 test file(s) passed
```

## 判定

- ✅ 5 パターン全て正解、fusion 適用範囲が大幅拡大
- ✅ "scale を含まない" 安全策 (plain_add は fuse しない) も機能
- ✅ Almide 全テスト維持
- 🟡 `kb * -1` のような定数畳み込みは別 pass の仕事 (現状 fma_kb=2 のような自明な
  ケースで `(2.0 * -1.0)` が emit される、Rust が後で const-fold)

## 数値畳み込みも欲しい場合

将来的に簡易 const-fold pass を加えるか、`negate_scalar` 内で「scalar が
LitFloat なら直接 -値 を作る」最適化をするとさらに綺麗に。今は Rust の
optimizer に任せる。

## 次への示唆

1. **`neg(scale(a, k))`** とか **3 項以上の chain** の fusion (`add(add, scale)` 等)
2. **WASM SIMD128** を `matrix.fma` の inner loop に enable
3. **constant-fold pass** で `(2.0 * -1.0)` → `-2.0` 等の自明な計算を除去
4. **bench rerun** で chain 改善の数値化

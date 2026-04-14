# 0044 — `ConstFoldPass` (BinOp/UnOp on literals)

**日付**: 2026-04-14
**項目**: MatrixFusionPass の artifact (`(kb * -1.0)` 等) をクリーンナップ + 一般的な数値定数畳み込み

## 動機

iter 41 で fusion 拡張時、`sub(scale, scale)` が `fma(a, ka, b, kb * -1.0)` に
emit されていた。`kb` が literal なら直接 `-kb` にしたい (Rust optimizer は
やってくれるが IR が綺麗になる + 他の pass の入力として綺麗)。

## 実装

`crates/almide-codegen/src/pass_const_fold.rs` (新規):

- BinOp on `LitFloat × LitFloat`: `+/-/*/`/ を計算 (`/0` のみ skip)
- BinOp on `LitInt × LitInt`: checked_add/sub/mul/div/rem (overflow なし)
- UnOp::NegFloat / NegInt on literal: `-value`
- 恒等簡約 (identity simplification):
  - `x + 0` / `0 + x` → `x`
  - `x - 0` → `x`
  - `x * 1` / `1 * x` → `x`
  - `x / 1` → `x`

target.rs の Rust + WASM 両 pipeline に MatrixFusionPass の **直後** に追加。

## 検証

```almide
fn lit_sub(a, b) = matrix.sub(matrix.scale(a, 2.0), matrix.scale(b, 3.5))
fn add_zero(x: Float) -> Float = x + 0.0
fn mul_one(x: Int) -> Int = x * 1
```

生成 Rust:
```rust
pub fn lit_sub(a, b) -> AlmideMatrix {
    almide_rt_matrix_fma(&a, 2f64, &b, -3.5f64)   // (3.5 * -1) → -3.5 ✓
}
pub fn add_zero(x: f64) -> f64 { x }   // x + 0 → x ✓
pub fn mul_one(x: i64) -> i64 { x }    // x * 1 → x ✓
```

iter 41 で残っていた `sub_neg(a, b) = matrix.sub(a, matrix.neg(b))` も:
- before fold: `fma(a, 1, b, -1*-1)`
- after fold:  `fma(a, 1, b, 1)` ✓

## 検証2

```console
$ almide test
All 201 test file(s) passed
```

## 判定

- ✅ Float / Int の四則演算と negation で literal × literal を畳み込み
- ✅ identity simplification (x+0, x*1 等) も含む
- ✅ overflow / div0 / mod0 は安全に skip (checked_*)
- ✅ Almide 全 201 test pass
- ✅ MatrixFusionPass の artifact 解消

## 制約

- 関数呼び出し結果は畳み込まない (純粋性判定なし、conservative)
- 多変数代数簡約 (`(a+b) - b → a` 等) は未対応
- 浮動小数の結合則簡約は未対応 (NaN/Inf を変えるリスク)

## 次への示唆

ConstFoldPass で「コードが綺麗になった」だけでなく:
- bench で literal 経由の chain が一段速くなる (Rust optimizer の負担減)
- 後続 pass (peephole 等) の入力が綺麗 → 連鎖最適化チャンス増
- IR debug dump が読みやすい

次の fundamentals:
1. 多変数代数簡約 (`(a+b) - a → b` 等)
2. **WASM bytecode 最適化** (wasm-opt 統合)
3. **Matrix[T] dtype** (本体大改修)

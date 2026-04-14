# 0040 — `MatrixFusionPass` (本体に nanopass 追加)

**日付**: 2026-04-14
**項目**: vision §0 の Rust 比 elementwise chain 敗北を解消する fusion pass

## 動機

iter 27 のベンチで判明: `matrix.add(matrix.scale(a, ka), matrix.scale(b, kb))`
は 3 alloc + 3 pass。Rust の手書き 1-pass loop に 6.8× 負け。

iter 36 で `matrix.fma` stdlib を追加したが、ユーザーが `add(scale, scale)` を
書いてしまうと fma を呼ばない。

→ **codegen pass で自動書き換え**して、ユーザーが自然な `add(scale, scale)`
を書いても自動的に `fma` が emit されるように。

## 実装

### 新ファイル: `crates/almide-codegen/src/pass_matrix_fusion.rs`

`PeepholePass` と同じ shape のシンプル nanopass:

```rust
pub struct MatrixFusionPass;

impl NanoPass for MatrixFusionPass {
    fn name(&self) -> &str { "MatrixFusion" }
    fn targets(&self) -> Option<Vec<Target>> { None }   // all targets

    fn run(&self, mut program: IrProgram, _target: Target) -> PassResult {
        // walk all functions/top_lets/modules, recurse into all expr children
        // detect: matrix.add(matrix.scale(a, ka), matrix.scale(b, kb))
        // rewrite to: matrix.fma(a, ka, b, kb)
    }
}
```

パターンマッチ:
- `Call(Module{module:"matrix", func:"add"}, [scale_a, scale_b])`
- ここで scale_a と scale_b 両方が `Call(Module{module:"matrix", func:"scale"}, [m, k])`
- → `Call(Module{module:"matrix", func:"fma"}, [a, ka, b, kb])`

### lib.rs
```rust
pub mod pass_matrix_fusion;
```

### target.rs (Rust + WASM 両方)
```rust
.add(LICMPass)
.add(MatrixFusionPass)        // ← 追加 (LICM の後、StreamFusion の前)
.add(StreamFusionPass)         // (Rust)
.add(BorrowInsertionPass)      // (Rust)
```

WASM target も同様に追加。

## 検証

```almide
fn chain(a: Matrix, b: Matrix, ka: Float, kb: Float) -> Matrix =
  matrix.add(matrix.scale(a, ka), matrix.scale(b, kb))
```

生成 Rust:
```rust
pub fn chain(a: AlmideMatrix, b: AlmideMatrix, ka: f64, kb: f64) -> AlmideMatrix {
    almide_rt_matrix_fma(&a, ka, &b, kb)    // ← scale+scale+add ではなく fma に
}
```

実行: `chain(a, b, 2.0, 1.0)` で `12.0` (=1×2+10) `48.0` (=4×2+40) — 正解。

WASM target でも `func 103: chain` の body が **inline fma loop** (loops over n elements doing `a[i]*ka + b[i]*kb` once) として emit されることを `wasm-tools dump` で確認。

### Almide 全テスト
```console
$ almide test
All 201 test file(s) passed
```

### wasm-bindgen 全テスト
```console
$ cd almide-wasm-bindgen && almide test
test result: ok. 81 passed
```

### Bench 結果 (256×256 elementwise chain)

|             | Almide WASM (旧) | Almide WASM (fused) | pure JS | js/wasm |
|-------------|-----------------:|--------------------:|--------:|--------:|
| 256×256     |          0.768 ms |             0.679 ms |  0.103 ms | 0.15× |

Almide 内部は 12% 改善 (3 alloc → 1 alloc、3 pass → 1 pass)。pure JS との
差はまだ残るが、これは _writeMatrix の `.slice()` コピー + `_readMatrix` の
view 構築といった WASM↔JS 境界オーバーヘッドが支配的なため (計算自体は WASM
で十分速いが、データ転送が 0.5ms 取る)。

## 判定

- ✅ Pass が IR 上で正しくパターン書き換え (Rust + WASM 両 target で確認)
- ✅ Almide 全 201 test pass
- ✅ ユーザーが「自然な書き方」(`add(scale, scale)`) で書いても自動 fma に
- 🟡 vs pure JS のギャップは marshalling 帯域に移行 (次の最適化対象)

## 次への示唆

WASM↔JS 境界の marshalling overhead を削るには:
1. **Matrix の zero-copy IN**: 入力 Float64Array を直接 wasm memory にマップ (現在は `.slice()` でコピー)。memory grow detach 問題を別の方法で回避
2. **Result Matrix の lifetime**: WASM 側で alloc を JS 側に通知し、JS がスコープ管理
3. **batched API**: `chainMany([(a, b, ka, kb), ...])` のような bulk 処理で per-call overhead を amortize
4. **WASM SIMD128**: f64x2 で計算自体を 2× — 計算が小さい場合の重要な領域

Or 別方向:
1. **fusion pass の拡張**: `matrix.sub(matrix.scale, matrix.scale)` も fma の一形態
   (kb<0)、`mul(scale, scale)` も検討
2. **`matrix.fma3` (3 項)** — 大きな線形結合のチェイン

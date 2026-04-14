# 0043 — `matrix.scale` / `add` / `sub` / `div` も SIMD f64x2 化

**日付**: 2026-04-14
**項目**: vision §0「SIMD128 emit」を fma 以外にも展開

## 動機

iter 42 で fma だけ SIMD 化した。だが MatrixFusionPass が fuse できないケース
(`matrix.scale(m, k)` 単体、`matrix.add(a, b)` で両方とも生 matrix な場合等)
は scalar f64 ループのまま。

→ scale / add / sub / div も SIMD 化して、fusion されない素のチェインも 2-wide。

## 実装

`crates/almide-codegen/src/emit_wasm/calls_matrix.rs`:
- `"add" | "sub" | "div"` arm: SIMD-then-scalar-tail。`f64x2_add` / `_sub` / `_div`
  のいずれかを method で分岐
- `"scale"` arm: 同じパターン、`f64x2_splat(s); f64x2_mul`

`crates/almide-codegen/src/emit_wasm/wasm_macro.rs`:
- 既存の `f64x2_mul` / `f64x2_add` / `f64x2_splat` に加えて `f64x2_sub` /
  `f64x2_div` を追加

## 検証

```console
$ almide test
All 201 test file(s) passed
```

### 正しい結果 (3×3、9 要素、odd-tail を踏む)

```js
scale 3x3 (odd len 9):   [ 2,  4,  6,  8, 10, 12, 14, 16, 18 ]
add 3x3 (odd len 9):     [11, 22, 33, 44, 55, 66, 77, 88, 99]
```
SIMD inner loop が 4 ペア処理 → scalar tail で最後の 1 要素処理、両方ともに正解。

### Binary content
4 関数 (s/ad/su/dv) で **15 個の SIMD ops** が wasm に emit (v128_load /
v128_store / f64x2_mul / f64x2_add / f64x2_sub / f64x2_div / f64x2_splat 各
適切な箇所)。

## 判定

- ✅ 4 ops 全て SIMD 化、odd-tail 正常動作
- ✅ Almide 全 201 test pass
- ✅ matrix.fma に揃って elementwise primitives は全て 2-wide
- ✅ MatrixFusionPass で fma に潰せないコードも自動で SIMD 恩恵

## 累積効果

`matrix.fma` (iter 42) + `scale`/`add`/`sub`/`div` (本 iter) = elementwise
primitive 全 5 op が SIMD f64x2 化。fusion されない素のチェイン
(`matrix.scale → matrix.scale → matrix.add` を fuse できない場合等) でも
各 op が 2-wide で動く。

実際の bench effect は iter 42 と同様 marshalling 律速で見えにくいが、
compute-heavy 大行列・batched API・zero-copy in などが整えば一気に表面化。

## 次への示唆

1. **`matrix.mul_scaled` / `matrix.mul_t` 等の派生 mul も SIMD** (matmul は既に SIMD 化済)
2. **`f64x2 fma`** Wasm spec の relaxed-simd 提案を使うとさらに高速 (mul_add 1 命令)
3. **constant fold pass**: fusion で `(kb * -1.0)` 等が emit される箇所を簡素化
4. **Matrix[T]**: f32 で f64x2 の代わりに **f32x4** を使えば 4-wide で 2× さらに早い

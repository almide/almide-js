# 0042 — `matrix.fma` の WASM emit に SIMD128 (f64x2) 追加

**日付**: 2026-04-14
**項目**: vision §0「SIMD128 emit でさらに 2-4×」の最初の一歩

## 実装

`crates/almide-codegen/src/emit_wasm/calls_matrix.rs` の `"fma"` arm を
SIMD-then-scalar-tail パターンに書換:

```wasm
i = 0
loop_simd:
  if i + 1 >= total: break  ; need room for 2 lanes
  v_a = v128.load(a + 8 + i*8)
  v_a *= f64x2.splat(ka)
  v_b = v128.load(b + 8 + i*8)
  v_b *= f64x2.splat(kb)
  v_a += v_b
  v128.store(dst + 8 + i*8, v_a)
  i += 2
loop_end

if i < total:                  ; odd-length tail
  scalar fma at index i
```

matmul の SIMD パスと同じ idiom (matmul は既に SIMD 化済)。

## 検証

```console
$ almide test
All 201 test file(s) passed
```

WASM dump で f64x2 ops の存在確認:
```
$ wasm-tools dump fuse_test.wasm | grep -c "f64x2\|v128_load\|v128_store"
8
```

8 instances (load_a, load_b, splat_ka, splat_kb, mul, mul, add, store) ×
1 chain function = 8 SIMD ops. 完璧。

## bench で見えない理由

256×256 elementwise chain ベンチ:
- WASM SIMD: 0.692 ms  
- pure JS:    0.112 ms (V8 JIT 自動 SIMD 化が効く)
- 比: 0.16× (Rust 比と同様、wasm が遅い)

理由: per-call で 64K f64 = 512KB のデータが `_writeMatrix.slice()` →
WASM linear memory → `_readMatrix` view と 2 往復。512KB × 3 = 1.5MB の
データ移動が支配。compute は数百 microsec 以下に縮んでも見えない。

In-wasm ループでも測ろうとしたが LICM がループ不変式と判定し hoisted:
```rust
let mut r = almide_rt_matrix_fma(&a, ka, &b, kb);
let __licm = almide_rt_matrix_fma(&a, ka, &b, kb);
while (i < 99) { r = __licm.clone(); i += 1; }
```
LICM の動作自体は正しく、別 bench で SIMD effect 単離するには副作用ありの
スタイル必要。

## SIMD は何の役に立つか

bench に出ない = SIMD 入れる意味ない、ではない:

1. **計算 dominant な大行列**: 数千×数千の matmul では SIMD effect が見える
   (matmul は既に SIMD 化済、それを使う chain でも自動で乗る)
2. **batched API future**: 1 boundary で N 個の演算を回す API では compute
   が再び支配的になり SIMD 効果が目立つ
3. **future zero-copy IN**: `_writeMatrix` のコピーを skip できる API になれば
   compute がボトルネックに移行
4. **WASM SIMD は無料**: バイナリサイズへの影響軽微、ほぼノーリスク

## 判定

- ✅ matrix.fma が SIMD128 で 2-wide
- ✅ Almide 全 201 test pass
- ✅ 将来 marshalling 改善時に effect が表面化する fundamentals 整備
- 🟡 現在 bench は marshalling 律速、SIMD は隠れた状態

## 次への示唆

実 SIMD effect を見るには:
1. **batched API**: `matrix.batch_fma([(a, ka, b, kb), ...])` 等で per-call cost 償却
2. **input view 直接マップ**: detach 問題を別解 (shadow buffer 等)
3. **`scale`、`add`、`sub` も SIMD 化** — fma だけだと chain が fma に潰れた時しか効かない
4. **fusion pass の更なる拡張** (3 項以上の chain → 別 stdlib fn)

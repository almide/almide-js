# 0036 — `matrix.fma` stdlib 関数追加 (本体貢献第1弾)

**日付**: 2026-04-14
**項目**: P2-4 fusion ベンチで顕在化した elementwise chain の負けを埋める手動 fusion 関数

## 動機

iter 25 の chain ベンチで判明:
- `matrix.add(matrix.scale(a, ka), matrix.scale(b, kb))` は 3 pass + 3 alloc
- 同じ計算を JS hand-fused 1 pass loop に対して **256×256 で Almide が 7× 負け**
- 真の fusion pass は大物。中間策として `matrix.fma(a, ka, b, kb)` を 1 pass で実装。

## 変更

### `stdlib/defs/matrix.toml` — 新 entry
```toml
[fma]
description = "Fused multiply-add: `a*ka + b*kb` in a single pass with one allocation."
example = 'matrix.fma(a, 1.5, b, -0.5)'
params = [{ name = "a", type = "Matrix" }, { name = "ka", type = "Float" },
          { name = "b", type = "Matrix" }, { name = "kb", type = "Float" }]
return = "Matrix"
rust = "almide_rt_matrix_fma(&{a}, {ka}, &{b}, {kb})"
ts = "__almd_matrix.fma({a}, {ka}, {b}, {kb})"
```

### `runtime/rs/src/matrix.rs` — Rust runtime
```rust
pub fn almide_rt_matrix_fma(a: &AlmideMatrix, ka: f64, b: &AlmideMatrix, kb: f64) -> AlmideMatrix {
    a.iter().zip(b.iter())
        .map(|(ar, br)| ar.iter().zip(br.iter()).map(|(x, y)| x * ka + y * kb).collect())
        .collect()
}
```

### `crates/almide-codegen/src/emit_wasm/calls_matrix.rs` — WASM emit
新 `"fma"` arm を追加。アセンブリ:
- alloc 8 + total*8 (1回)
- ループ内: `dst[i] = a[i]*ka + b[i]*kb` (4 loads + 2 muls + 1 add + 1 store)
- vs scale+scale+add: 3 alloc + 3 loops = 6 loads + 2 muls + 1 add + 3 stores

## 結果

### Bench (M-series Mac, Node 22)

```
size   fma (ms)   legacy (ms)   speedup
-----  ---------  ------------  -------
 64×64    0.023        0.041    1.81×
128×128   0.096        0.165    1.72×
256×256   0.489        0.792    1.62×
```

**`matrix.fma` は legacy chain より平均 ~1.7× 速い**。

### Chain ベンチ更新 (vs pure JS)
- iter 25 (legacy): 256×256 で Almide 0.768 ms vs JS 0.103 ms (Almide 0.13×)
- 今回 fma 採用: 256×256 で Almide 0.489 ms vs JS 0.103 ms (Almide 0.21×)

JS 比はまだ負けだが、3 op chain → 1 op に書き換えるだけで 30% 改善。フル fusion pass
が入れば残りの 5× は埋まる見込み。

## 制約

- **Rust target は develop 既存バグで verify 不可**: matrix.rs と burn matrix_burn.rs の
  シンボル衝突で 106 件の duplicate definition error。これは私の変更とは無関係 (本ブランチ
  pre-existing)
- **WASM memory grow 問題**: 大きい行列 (512×512+) の繰り返し alloc で view が detached。
  これは wasm-bindgen 側 `_writeMatrix` の責任 — alloc 後に view を取り直すべき
- 本 iter は **fma 自体は emit OK + bench 動作確認** で完了とする

## 判定

- ✅ stdlib 3 箇所 (toml + Rust + WASM emit) に同時追加
- ✅ WASM target で動作 + speedup 数値取得
- 🟡 Rust target verify は develop バグ修正後

## 次への示唆

1. **wasm-bindgen 側 `_writeMatrix` の memory-grow 安全性向上** — 大行列で crash しない
2. **真の fusion pass** — `add(scale(a, k1), scale(b, k2))` を自動で fma に書き換え
3. **`matrix.fma3` (3 項版)** — `a*ka + b*kb + c*kc` 等の chain にも対応
4. **Rust target の matrix runtime 衝突修正** (Almide 本体側、別タスク)

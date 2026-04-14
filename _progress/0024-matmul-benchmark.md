# 0024 — Matmul ベンチ (P2-4 の第一成果)

**日付**: 2026-04-14
**項目**: P2-4 fusion ベンチ — Leapfrog の数値的証明第1段

## Definition of Done

- Almide の `matrix.mul` を WASM 経由で呼ぶコードと、同等の pure-JS 実装を比較
- 複数サイズ (16-256) で計測
- Almide WASM が pure JS を上回ることを示す
- 再現可能な手順を docs に残す

## ベンチ

```almide
// examples/bench/matmul.almd
fn matmul(a: Matrix, b: Matrix) -> Matrix = matrix.mul(a, b)
```

Pure-JS baseline (cache-friendly i,k,j 順、Float64Array):
```js
function jsMatmul(a, b) {
  const rows = a.rows, inner = a.cols, cols = b.cols;
  const out = new Float64Array(rows * cols);
  const ad = a.data, bd = b.data;
  for (let i = 0; i < rows; i++) {
    for (let k = 0; k < inner; k++) {
      const aik = ad[i * inner + k];
      for (let j = 0; j < cols; j++) {
        out[i * cols + j] += aik * bd[k * cols + j];
      }
    }
  }
  return { rows, cols, data: out };
}
```

## 結果 (M-series Mac, Node 22.16)

| size     | Almide WASM (ms) | pure-JS (ms) | 速度比 |
|:--------:|-----------------:|-------------:|:------:|
| 16×16    |            0.003 |        0.006 | 1.97×  |
| 64×64    |            0.068 |        0.302 | 4.46×  |
| 128×128  |            0.517 |        2.444 | 4.72×  |
| 256×256  |            4.012 |       19.284 | **4.81×** |

## 評価

- **256×256 で ~5× 高速**、64×64 以上の実用サイズでは安定して 4.5–4.8×
- 16×16 で 2× 弱なのは call overhead 律速 (計算量が少なすぎる)
- JS 側が既に Float64Array + cache-friendly な naive matmul で最適化済
- Almide WASM 側は `emit_wasm/calls_matrix.rs` の tiled block matmul (cache locality)

## Vision §2 Leapfrog への意義

「Almide が選ばれる数値的理由」第1証拠:

- 同じ計算を Almide で 1 行 (`matrix.mul(a, b)`) 書いただけで、pure JS 比 5×
- wasm-bindgen 経由の読み出しは zero-copy Float64Array view なので marshalling 0
- Rust + ndarray + wasm-bindgen を手で書いた場合の速度に近いはず (比較要計測)
- SIMD128 未適用状態でこの差 — 有効化で更に 2-4× 期待

## 成果物

- `almide-wasm-bindgen/examples/bench/matmul.almd` — ソース
- `.../matmul_bench.mjs` — bench runner
- `.../README.md` — 再現手順 + 実測表

## 判定

- ✅ Almide が明確な WASM レバレッジを数値で示した
- ✅ ベンチ再現可能
- 🟡 Rust+ndarray, NumPy の比較はまだ未 (次イテレーションの候補)
- 🟡 "fusion" 自体 (複数演算チェインの融合) はベンチしていない — これは Almide 本体の fusion pass を叩く別ベンチが必要

## 次への示唆

1. **Rust ndarray + wasm-bindgen ベンチ** — Rust との直接比較、vision の主戦場
2. **chain 演算の fusion ベンチ** — `scale → add → sum` の chain で pass の効果を可視化
3. **P2-3 shape-spec (branded Matrix 型)** — compiler 側 shape-spec 実装待ち
4. **P1-5 `@import_js`** — compiler 拡張
5. **nested Record field** — P1-6 minor 残

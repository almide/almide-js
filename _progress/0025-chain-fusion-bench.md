# 0025 — Chain fusion ベンチ — fusion 未達を数値化

**日付**: 2026-04-14
**項目**: P2-4 fusion ベンチ第2段 — 演算チェイン (`scale → scale → add`) で Almide の fusion pass 効果を見る

## Definition of Done

- `matrix.add(matrix.scale(a, ka), matrix.scale(b, kb))` 相当を Almide と pure JS で比較
- fusion が効いていれば Almide が勝つはず
- 結果を honest に記録

## 実測

### scale_add (2 scales + 1 add, elementwise のみ)

```almide
fn scale_add(a: Matrix, b: Matrix, ka: Float, kb: Float) -> Matrix =
  matrix.add(matrix.scale(a, ka), matrix.scale(b, kb))
```

JS baseline (1 pass fused):
```js
for (let i = 0; i < n; i++) out[i] = ad[i] * ka + bd[i] * kb;
```

| size    | Almide WASM | pure JS (fused) | 速度比 |
|:-------:|------------:|----------------:|:------:|
| 64×64   |    0.039 ms |        0.007 ms | **0.19×** (JS 勝ち 5.3x) |
| 128×128 |    0.163 ms |        0.027 ms | 0.17× |
| 256×256 |    0.768 ms |        0.103 ms | 0.13× |
| 512×512 |    2.992 ms |        0.480 ms | 0.16× |

### shift_scale_square ((m-shift)*k 後に matmul)

matmul が計算量の大半を占めるケース:

| size    | Almide WASM | pure JS | 速度比 |
|:-------:|------------:|--------:|:------:|
| 32×32   |    0.070 ms |   0.054 ms | 0.77× |
| 64×64   |    0.202 ms |   0.353 ms | 1.75× |
| 128×128 |    0.925 ms |   2.834 ms | **3.06×** |

## 分析

### elementwise chain は WASM が負ける

**原因**: Almide の現行 codegen は `matrix.scale` / `matrix.add` の chain を **個別の呼び出し** として emit する。

```almide
matrix.add(matrix.scale(a, ka), matrix.scale(b, kb))
```
↓ 現状の codegen
```
tmp1 = matrix.scale(a, ka)    // alloc + loop
tmp2 = matrix.scale(b, kb)    // alloc + loop
out  = matrix.add(tmp1, tmp2) // alloc + loop
```

**3 pass + 3 alloc** vs JS の **1 pass 0 alloc**。計算量が単純な場合、メモリ帯域と cold cache 効果で JS fused loop が圧勝する。

### 計算量が大きい op では WASM が勝つ

`shift_scale_square` は内側に matmul を含むので、O(n³) の計算が O(n²) の alloc overhead を隠す。128×128 で 3× 勝ち。

### Vision §2 への意義

- **Matmul 単体は明確に勝つ (前 iter の 4.81×)**
- **Chain elementwise は現状負ける** — fusion pass が効いていない
- これが Almide の **fusion pass を実装すれば伸びる** 領域 (memory の `project_numpy_beat_strategy` 参照)

JS hand-fused と同等以上を「自然な書き方で」出すには:
1. `matrix.scale` + `matrix.add` を 1 pass に fuse する pass を codegen に追加
2. または `matrix.fma(a, ka, b, kb)` のような fused op を stdlib に用意
3. AOT の構造的優位はあるが、現状は未活用

## 成果物

- `examples/bench/chain.almd` — ベンチソース
- `examples/bench/chain_bench.mjs` — runner
- 本 snapshot — 数値と分析

## 判定

- ✅ fusion 未達を数値で示した (valuable 負の結果)
- ✅ 「どこに投資すれば Almide が Rust/JS/NumPy を超えるか」の方向性を提示
- ✅ Matmul の勝利と併せて Leapfrog 戦略のトレードオフが可視化

## 次への示唆

1. **Almide fusion pass 実装** — elementwise chain 用の linear algebra fusion (Almide 本体のタスク)
2. **`matrix.fma` (fused multiply-add)** stdlib 関数を追加 — 手動 fusion の受け皿
3. **Rust+ndarray+wasm-bindgen との直接比較** — Rust が同じ chain でどう振る舞うか
4. **P1-5 `@import_js`** — compiler 拡張
5. **P2-3 shape-spec** — compiler 側先行待ち

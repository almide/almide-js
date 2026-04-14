# 0048 — Matrix persistent handle API で chain 境界 cost を消す

**日付**: 2026-04-14
**項目**: P2-4 chain elementwise の JS→WASM 境界 cost 攻撃 — 「Matrix を WASM に置いたまま handle だけやり取りする」

## なぜ

iter 25 の bench で chain (`add(scale, sub(neg, scale))`) は pure JS fused に **7× 負け** ていた。calls ごとに `_writeMatrix` で Float64Array → WASM linear memory にコピー、`_readMatrix` で view を返す往復が支配的。**計算速度ではなく境界越えコスト**が律速。

## 実装 (almide-wasm-bindgen のみ、Almide 本体は無変更)

`src/mod.almd` `generate_esm`:

```js
// Persistent handle into WASM memory. ptr + shape、.data は lazy getter。
export class Matrix {
  constructor(ptr, rows, cols) { this._ptr = ptr|0; this.rows = rows|0; this.cols = cols|0; }
  get data() {  // 毎回 _exports.memory.buffer から view を作る (grow-safe)
    return new Float64Array(_exports.memory.buffer, this._ptr + 8, this.rows * this.cols);
  }
  toFloat64Array() { return this.data.slice(); }
  toJSON() { return { rows: this.rows, cols: this.cols, data: this.toFloat64Array() }; }
}

function _writeMatrix(m) {
  // FAST PATH: すでに WASM memory にある handle ならそのまま ptr を返す (0 コピー)
  if (m instanceof Matrix) return m._ptr;
  // SLOW PATH: 従来の {rows, cols, data: Float64Array | number[]} → copy into WASM
  ...
}

function _readMatrix(ptr) {
  ...
  return new Matrix(ptr, rows, cols);  // plain object ではなく handle instance を返す
}
```

`.d.ts`:

```ts
export class Matrix {
  readonly _ptr: number;
  readonly rows: number;
  readonly cols: number;
  readonly data: Float64Array;
  toFloat64Array(): Float64Array;
  toJSON(): { rows: number; cols: number; data: Float64Array };
}
export type MatrixInput =
  | Matrix
  | { rows: number; cols: number; data: Float64Array | number[] };

export function scale(m: MatrixInput, k: number): Matrix;  // 入力は union、出力は tight class
```

## bench (N=256, 4-op chain, 200 iter 平均)

```js
m.add(m.scale(A, 2), m.sub(m.neg(B), m.scale(C, 0.5)))
```

| 経路                                   | time/iter | vs pure-JS |
|----------------------------------------|----------:|-----------:|
| **A) Matrix handle (今回)**            |  0.207 ms | **1.30×** negative |
| B) plain-object round-trip (旧相当)    |  2.923 ms | 18.3× negative |
| baseline) pure JS fused 1-loop         |  0.160 ms | — |

- **A vs B: 13.0× 高速化** — 境界越え cost がほぼ消えたことを確認
- **iter 25 の 7× loss → 1.3× loss** — 5.4× のギャップ縮小
- Almide 本体は無変更、wasm-bindgen の JS 層のみで達成

## 残り 1.3× の正体

**計算パス数の差**が原因、境界越えではない。

- pure JS: 1 ループ、1 alloc (全 op を JIT が fuse)
- Almide chain: 4-5 WASM calls = 4-5 ループ、各 N²=65536 要素 × 8 byte = 512 KB を読み書き = 2 MB+

**memory-bandwidth bound**。scale/neg/sub/add を個別 fn として JS から呼ぶ限り、パス数は減らない。倒すには:
1. **compose fn 化**: Almide 側で chain を 1 fn にまとめて export → MatrixFusionPass が fma 1-2 パスに融合
2. **Matrix[T] f32 dtype**: 同 shape で memory 半分 → bandwidth 倍、SIMD lane 倍

iter 49 で ① の compose fn 経由のベンチを取る。

## 検証

```console
$ cd almide-wasm-bindgen && almide test
All 1 test file(s) passed  # 81 tests

$ # 非 Matrix モジュールの回帰なし
$ lander --target wasm spec/mathlib.almd
area(Circle r=2): 12.566370614359172
distance((0,0),(3,4)): 5

$ # Matrix module chain
$ node ... chain bench
chain-handle avg:   0.207 ms
pure-JS fused avg:  0.160 ms
ratio Almide/JS:    1.30× loss (was 7× loss at iter 25)
```

## 判定

- ✅ Matrix class が handle を保持、`.data` は grow-safe getter
- ✅ fast path `instanceof Matrix → ptr` で 0 コピー
- ✅ 後方互換 (plain-object 入力は旧コピー経路)
- ✅ `.d.ts` に `MatrixInput` union と `Matrix` class を自動生成
- ✅ Almide 本体変更なし
- ✅ wasm-bindgen 81 テスト + 非 matrix モジュール regression なし
- ✅ chain bench 7× loss → 1.3× loss (**5.4× ギャップ縮小**)

## 制約

- `__heapRestore` で ptr が無効化される点は旧 API と同じ。ユーザは scope に応じ `.toFloat64Array()` で詰め替える
- `Matrix._ptr` は実装詳細だが readonly public にしている (TS structural 型との相性)
- fast path は同じモジュール内の `Matrix` class のみ。別モジュール間で Matrix を受け渡しする場合は型 compat が要る (同一 ptr 空間でないと無効)

## 次への示唆

1. **iter 49: compose fn bench** — Almide 側で chain を 1 fn にまとめた場合の数字を取り、fusion pass が JS fused と拮抗/勝つか確認
2. **iter 50+: Matrix[T] f32** — bandwidth を半分に
3. **withArena() 高レベル API** — `__heapSave/restore` を scope で自動化し、chain 内の handle をまとめて回収

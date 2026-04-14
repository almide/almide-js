# 0023 — Matrix zero-copy TypedArray (P2-1 ✅)

**日付**: 2026-04-14
**項目**: P2-1 Matrix[T] を JS で ergonomic に — **Leapfrog の核**

## Definition of Done

- Almide の `Matrix` を JS 側で `{ rows, cols, data: Float64Array }` にマップ
- Read 側は **zero-copy view** (Float64Array が WASM linear memory を直接参照)
- Write 側は Float64Array/Array 両方受容、`.set()` で bulk copy
- TS interface が `.d.ts` に出る
- 72 → 77 tests

## Almide Matrix ABI

`emit_wasm/calls_matrix.rs:477` より:

- `Ty::Matrix` = i32 pointer
- Layout: `[rows:i32 (4 bytes)][cols:i32 (4 bytes)][f64 LE × rows × cols]`
- WASM matrix runtime は **f64 only** (dtype は今後)

## 実装

### `src/mod.almd`

- `ts_type` "matrix" → `"Matrix"` (predefined interface 名)
- `to_wasm` / `from_wasm` → `_writeMatrix(expr)` / `_readMatrix(expr)`
- `is_supported_ty` matrix → true
- `ty_uses_matrix` / `fn_uses_matrix` で Matrix を使う fn があるか判定
- `uses_matrix` なら Matrix interface + helpers を条件付きで emit

### 生成 TS
```ts
export interface Matrix {
  rows: number;
  cols: number;
  /** Row-major f64 data. Read-side is a zero-copy view over WASM
   *  memory — call `.slice()` if you need it to survive WASM grow. */
  data: Float64Array;
}
```

### 生成 JS (zero-copy な point)
```js
function _readMatrix(ptr) {
  const buf = _exports.memory.buffer;
  const view = new DataView(buf);
  const rows = view.getInt32(ptr, true);
  const cols = view.getInt32(ptr + 4, true);
  const data = new Float64Array(buf, ptr + 8, rows * cols);  // ← VIEW
  return { rows, cols, data };
}
```

`new Float64Array(buf, byteOffset, length)` は **WASM memory buffer の既存領域に直接オーバーレイ** — 新しい allocation / copy が発生しない。wasm-bindgen 標準の MemoryView パターン。

### Write 側の最適化
```js
function _writeMatrix(m) {
  const rows = m.rows | 0;
  const cols = m.cols | 0;
  const n = rows * cols;
  const ptr = _exports.__alloc(8 + n * 8);
  const buf = _exports.memory.buffer;
  const view = new DataView(buf);
  view.setInt32(ptr, rows, true);
  view.setInt32(ptr + 4, cols, true);
  const out = new Float64Array(buf, ptr + 8, n);
  if (m.data instanceof Float64Array) {
    out.set(m.data);   // ← bulk copy via TypedArray (高速)
  } else {
    for (let i = 0; i < n; i++) out[i] = m.data[i];   // Array[] fallback
  }
  return ptr;
}
```

## 証拠

### テスト (72 → 77)

```console
$ almide test
test result: ok. 77 passed; 0 failed
```

### E2E

`/tmp/mat_test.almd`:
```almide
fn mat_double(m: Matrix) -> Matrix = matrix.scale(m, 2.0)
fn mat_get(m: Matrix, r: Int, c: Int) -> Float = matrix.get(m, r, c)
fn mat_zeros(rows: Int, cols: Int) -> Matrix = matrix.zeros(rows, cols)
fn mat_ones(rows: Int, cols: Int) -> Matrix = matrix.ones(rows, cols)
```

```console
$ node --input-type=module -e "
    import init, { mat_double, mat_get, mat_zeros, mat_ones } from './mat_test.js';
    await init();
    const z = mat_zeros(3, 4);
    console.log('zeros:', z.rows, 'x', z.cols, 'data is Float64Array:', z.data instanceof Float64Array, 'len:', z.data.length);
    const o = mat_ones(2, 3);
    console.log('ones:', Array.from(o.data));
    const m = { rows: 2, cols: 2, data: new Float64Array([1, 2, 3, 4]) };
    console.log('double:', Array.from(mat_double(m).data));
    console.log('get(0,0):', mat_get(m, 0, 0));
    console.log('get(1,1):', mat_get(m, 1, 1));
"
zeros: 3 x 4 data is Float64Array: true len: 12
ones: [ 1, 1, 1, 1, 1, 1 ]
double: [ 2, 4, 6, 8 ]
get(0,0): 1
get(1,1): 4
```

### 生成 `.d.ts`
```ts
export interface Matrix {
  rows: number;
  cols: number;
  data: Float64Array;
}

export function mat_double(m: Matrix): Matrix;
export function mat_get(m: Matrix, r: number, c: number): number;
export function mat_zeros(rows: number, cols: number): Matrix;
export function mat_ones(rows: number, cols: number): Matrix;
```

## Leapfrog の意義

- **Rust + wasm-bindgen** でも Matrix 相当は書けるが、手動で:
  - `#[wasm_bindgen]` struct + getter 群を定義
  - 各操作メソッドを明示
  - Float64Array ↔ Rust Vec<f64> のコピーが暗黙発生しやすい
- **Almide + wasm-bindgen**:
  - `Matrix` は言語第一級型、`fn mat_double(m: Matrix) -> Matrix` で済む
  - 自動生成 d.ts で TS 側も Matrix 型
  - read が zero-copy view
- これが vision §2 Leapfrog の「Rust より選ばれる理由」の片足

## 制約 / 次の一手

- 現状 Matrix は f64 (Float) 固定。**Matrix[T]** (dtype 分岐) は Almide 本体の課題
  (memory 参照: Phase 1-5 計画済み)。wasm_bindgen 側は iface が `matrix.dtype` を持つ
  ようになれば自然に分岐追加可能
- WASM memory grow で view が detached するリスクは docstring で警告
- 次候補: **P2-4 fusion ベンチ** (NumPy との比較) / **P2-3 shape-spec** (branded TS type)

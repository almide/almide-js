# 0051 — Tuple marshalling: 型汎用性の幅を広げる

**日付**: 2026-04-14
**項目**: 型汎用軸の拡張 — P1-6 の型橋渡し域に Tuple を追加。Rust+wasm-bindgen でも手書きが要る領域を Almide 側で自動化。

## なぜ

iter 50 の multihost smoke test で「ホスト汎用」は 6/7 runtime で実証。次は **型汎用** の埋め。競合比較:

| 型          | wasm-bindgen | AssemblyScript | Almide |
|-------------|--------------|----------------|--------|
| Record      | 要手書き     | ない            | ✅ 自動 |
| Variant     | 要手書き     | ない            | ✅ 自動 |
| Matrix      | ない         | ない            | ✅ 自動 |
| **Tuple**   | 要手書き     | ない            | ✅ **今回追加** |
| Map/Set     | 要手書き     | ない            | 🟡 next |

Tuple は TS では `[T1, T2, T3]` の形で頻出。Almide の `(Int, String)` 等を自動で TS 側 positional tuple に橋渡しするのは DX の大きな差別化。

## 実装 (wasm-bindgen のみ、Almide 本体無変更)

`src/mod.almd`:

### 1. サポート判定
```almide
fn tuple_supported(ty: Value) -> Bool = {
  let elems = get_arr(ty, "elements")
  elems |> list.fold(true, (acc, e) => acc and match get_kind(e) {
    "int" => true, "float" => true, "bool" => true, "string" => true,
    "named" => true, "matrix" => true,
    _ => false,
  })
}
```

プリミティブ + String + 名前付き型のみ。nested tuple / list / option は次 iter。

### 2. シグネチャ文字列
```almide
fn tuple_sig(ty) -> String  // (Int, String) → "IS", (String, Int) → "SI", (Int, Int, Float) → "IIF"
```

ユニークな tuple shape ごとに 1 組の helper を emit。

### 3. TS 型
```almide
"tuple" => {
  let parts = elems |> list.map((e) => ts_type(e)) |> list.join(", ")
  "[${parts}]"
}
```

`(Int, String)` → `[number, string]` (TS の strong positional tuple)。

### 4. Helper 生成 (`emit_tuple_helpers`)

Almide 本体の layout (`emit_wasm/collections.rs`) と一致:
- 要素を先頭から packed sequential に配置
- offset[i] = sum of wasm_byte_size(elements[0..i])
- 揃えなし (WASM は unaligned load/store を許容、setBigInt64/getBigInt64 も unaligned 安全)

```js
function _writeTuple_IS(arr) {
  const _t1 = _writeString(arr[1]);       // ポインタ型を __alloc 前に確定
  const ptr = _exports.__alloc(12);       // Int 8 + String ptr 4
  const view = new DataView(_exports.memory.buffer);
  view.setBigInt64(ptr + 0, BigInt(arr[0]), true);
  view.setInt32(ptr + 8, _t1, true);
  return ptr;
}

function _readTuple_IS(ptr) {
  const view = new DataView(_exports.memory.buffer);
  return [
    Number(view.getBigInt64(ptr + 0, true)),
    _readString(view.getInt32(ptr + 8, true)),
  ];
}
```

### 5. Dedup & emit
`collect_tuples_in_fn` で各 fn の param/return を walk し、ユニークな sig ごとに 1 回 emit:
```almide
let all_tuples = supported |> list.flat_map((f) => collect_tuples_in_fn(f))
let tuple_helpers = { ...dedup by sig... }
```

## 検証

### 入力 (Almide)
```almide
pub fn swap(p: (Int, String)) -> (String, Int) = (p.1, p.0)
pub fn stats(nums: List[Int]) -> (Int, Int, Float) = {
  let n = list.len(nums)
  let s = nums |> list.fold(0, (acc, x) => acc + x)
  (n, s, int.to_float(s) / int.to_float(n))
}
```

### 出力 (`.d.ts`)
```ts
export function swap(p: [number, string]): [string, number];
export function stats(nums: number[]): [number, number, number];
```

### 動作 (Node)
```console
$ node -e 'import("./tuple_test.js").then(async m => { await m.default();
    console.log("swap:", m.swap([42, "hello"]));
    console.log("stats:", m.stats([1,2,3,4,5])); })'
swap: [ 'hello', 42 ]
stats: [ 5, 15, 3 ]
```

### テスト
```console
$ almide test
All 1 test file(s) passed  # 83 tests (既存 81 + tuple 2)

$ # mathlib (tuple 使わない) 回帰なし
$ area(Circle r=2): 12.566370614359172
```

## 判定

- ✅ `(Int, String)` 等の Almide tuple を TS `[number, string]` に双方向 marshalling
- ✅ 3-ary 以上も動作 (`stats` の `(Int, Int, Float)` = 24 byte layout)
- ✅ unaligned load/store も WASM + TypedArray DataView で問題なし
- ✅ ユニーク sig ごとに 1 helper (dedup)
- ✅ wasm-bindgen 83 テスト緑、既存 Matrix/Record/Variant 経路 regression なし
- ✅ Almide 本体 無変更

## 制約

- 要素型は primitive / String / Named のみ。Nested tuple / List / Option は次 iter
- Almide 側 tuple は i64 を 4-byte 境界に置く (WASM は unaligned 許容だが、SIMD で問題が出るなら iter 52 で 8-byte align 検討)
- TS の tuple は positional のみ (named tuple はない)

## 汎用性の現在位置

| 型            | 状態 |
|---------------|------|
| String        | ✅ |
| Int / Float / Bool / Unit | ✅ |
| List[T]       | ✅ (primitives + String + Option + Named) |
| Option[T]     | ✅ |
| Result[T, E]  | ✅ (effect fn auto) |
| Record        | ✅ (nested field 含む) |
| Variant       | ✅ |
| Matrix        | ✅ (persistent handle) |
| **Tuple**     | ✅ **today** |
| Map / Set     | 🟡 next (iter 52) |
| Uint8Array / Bytes | 🟡 next |
| Date          | 🟡 (TS Date は Almide 側に型なし) |

**Rust+wasm-bindgen が手書きを要求する型のうち、Record / Variant / Matrix / Tuple の 4 種を Almide は自動化済み**。npm エコシステムで WASM SDK を書くときの DX として競合不在。

## 次への示唆

1. **iter 52: Map[K,V] / Set[T]** — stdlib の map/set と WASM ABI を JS Map/Set に橋渡し
2. **iter 53: Uint8Array / Bytes** — バイナリ IO の最低ライン
3. **iter 54+: tree-fuse (n-ary fma)** — perf 軸に戻り、compose fn の 1.3× loss を倒す

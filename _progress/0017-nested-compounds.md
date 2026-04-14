# 0017 — ネスト compound + stdlib type leak 修正 + TS precedence 修正

**日付**: 2026-04-14
**項目**: 複合型の再帰 dispatch 検証 + 2 件の生成物品質問題修正

## 新対応

- `List[Option[T]]` / `List[Record]` / `List[List[_]]` (汎用ポインタ要素 list)
- stdlib record (FileStat / ProcessStatus 等) の `.d.ts` への漏れ込み阻止
- `List[Option[T]]` の TS 型を `(T | null)[]` と正しく括弧付け

## 実装

### 1. 汎用 pointer list helpers

要素がポインタ型 (i32 4 bytes) の List に共通の helper `_writeListPtr` / `_readListPtr`
をプリアンブルに追加。per-element marshalling を callback で受け取り、再帰的に
対応可能。

```js
function _writeListPtr(arr, writeElem) {
  const len = arr.length;
  const elem_ptrs = new Array(len);
  for (let i = 0; i < len; i++) elem_ptrs[i] = writeElem(arr[i]);
  const ptr = _exports.__alloc(4 + len * 4);
  const view = new DataView(_exports.memory.buffer);
  view.setInt32(ptr, len, true);
  for (let i = 0; i < len; i++) view.setInt32(ptr + 4 + i * 4, elem_ptrs[i], true);
  return ptr;
}
```

`list_to_wasm` を inner kind で分岐: primitive は既存の特化 helper、
option/named/list は `_writeListPtr(arr, (v) => ${to_wasm(inner, "v")})` で再帰。

### 2. stdlib type leak 修正

`collect_named_in_ty(ty)` / `collect_named_in_fn(fn)` で、サポート対象 fn の
params/return から参照される `named` 型名を全て集める。`expand_named_deps`
で record フィールドの named 型も推移的に含める。

`generate_dts` / `generate_esm` で `types |> list.filter(...)` に
`list.contains(used_names, name)` を追加。

### 3. TS 型の括弧

```almide
"list" => {
  let inner = ts_type(...)
  if string.contains(inner, " ") then "(${inner})[]" else "${inner}[]"
}
```
スペース含む inner (`T | null` など) を自動パレンタイズ。

## 証拠

### テスト (67 → 69)

```console
$ almide test
test result: ok. 69 passed; 0 failed
```

追加: `generate_dts_skips_unreferenced_records`, `ts_type_parens_union_in_list`。

### E2E

`/tmp/nest.almd`:
```almide
type Point = { x: Float, y: Float }

fn filter_some(xs: List[Option[Int]]) -> List[Int] =
  xs |> list.filter_map((o) => o)

fn origins(ps: List[Point]) -> List[Bool] =
  ps |> list.map((p) => p.x == 0.0 and p.y == 0.0)

fn tag_positive(xs: List[Int]) -> List[Option[Int]] =
  xs |> list.map((x) => if x > 0 then Some(x) else None)
```

生成 `.d.ts` (**stdlib 漏洩なし、括弧 OK**):
```ts
export interface Point {
  x: number;
  y: number;
}

export function filter_some(xs: (number | null)[]): number[];
export function origins(ps: Point[]): boolean[];
export function tag_positive(xs: number[]): (number | null)[];
```

Node ランタイム:
```
filter_some([1, null, 3, null, 5]) = [1, 3, 5]
origins([{x:0, y:0}, {x:1, y:2}]) = [true, false]
tag_positive([-1, 2, -3, 4]) = [null, 2, null, 4]
```

## 判定

- ✅ 3 issue 全て解消
- ✅ 69 tests pass
- ✅ ネスト compound が dispatch 再帰で自然に動く
- ✅ 生成 TS が精度・浄化の両面で改善

## 次への示唆

1. **Variant** (user-defined tagged union、`type Shape = Circle(Float) | Square(Float)` 等)
2. **最小 WASI 実装** (`fd_write` で console.log → effect fn の実 IO)
3. **nested Record field** (`{ pt: Point, ... }` の named field)
4. `@import_js("fetch")` (P1-5)

Variant が次の大物。JS 側 discriminated union (`{ tag: 'Circle', value: number } | { tag: 'Square', value: number }`) に
マップできれば P1-6 の主要パートが揃う。

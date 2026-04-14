# 0011 — `List[String]` pass-through (v0.2 primitive list 完遂)

**日付**: 2026-04-14
**項目**: P1-1 残り (primitive 要素 List 全種)

## Definition of Done

- `List[String]` 双方向で通る、UTF-8 含む
- 空リストも通る
- `.d.ts` が `string[]`
- 42 → 45 tests

## 実装

ABI:
- `Ty::List` with inner `String` → pointer to `[len:i32 LE][ptr:i32 LE * len]`
- 各 ptr は既存 String ABI `[len:i32 LE][utf8]` を指す
- byte_size(String) = 4 (pointer)

`almide-wasm-bindgen/src/mod.almd`:

- `list_to_wasm` / `list_from_wasm` / `list_inner_supported` に `"string"` 追加
- `generate_esm` preamble に `_writeListString` / `_readListString` 追加

```js
function _writeListString(arr) {
  const len = arr.length;
  const elem_ptrs = new Array(len);
  for (let i = 0; i < len; i++) {
    elem_ptrs[i] = _writeString(arr[i]);  // 先に全要素書き込み (memory grow 対応)
  }
  const ptr = _exports.__alloc(4 + len * 4);
  const buf = _exports.memory.buffer;
  const view = new DataView(buf);
  view.setInt32(ptr, len, true);
  for (let i = 0; i < len; i++) {
    view.setInt32(ptr + 4 + i * 4, elem_ptrs[i], true);
  }
  return ptr;
}

function _readListString(ptr) {
  const buf = _exports.memory.buffer;
  const view = new DataView(buf);
  const len = view.getInt32(ptr, true);
  const elem_ptrs = new Array(len);
  for (let i = 0; i < len; i++) {
    elem_ptrs[i] = view.getInt32(ptr + 4 + i * 4, true);
  }
  const out = new Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = _readString(elem_ptrs[i]);
  }
  return out;
}
```

**重要**: `_writeListString` で要素を先に全部書き終えてから outer pointer array を alloc。これは memory grow が起きても要素 ptr (linear memory 上のオフセット) が有効なまま保たれるため。JS 側の DataView は alloc 後に取り直す。

## 証拠

### テスト (42 → 45)

```console
$ cd almide-wasm-bindgen && almide test
test result: ok. 45 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
```

追加 3 本:
- to_wasm/from_wasm list[string] ディスパッチ
- generate_dts list[string] → `string[]`
- generate_esm _writeListString / _readListString 注入

### E2E

`/tmp/list_str.almd`:
```almide
fn upper_all(xs: List[String]) -> List[String] = xs |> list.map((s) => string.to_upper(s))
fn concat_all(xs: List[String]) -> String = list.fold(xs, "", (a, b) => a + b)
fn join_lines(xs: List[String]) -> String = list.join(xs, "\n")
```

```console
$ node --input-type=module -e "
    import init, { upper_all, concat_all, join_lines } from './list_str.js';
    await init();
    console.log('upper_all([hello, world]):', upper_all(['hello', 'world']));
    console.log('upper_all(日本語):', upper_all(['日本語', 'almide']));
    console.log('concat_all([a,b,c]):', concat_all(['a', 'b', 'c']));
    console.log('concat_all([]):', concat_all([]));
    console.log('join_lines:', join_lines(['line1', 'line2', 'line3']));
"
upper_all([hello, world]): [ 'HELLO', 'WORLD' ]
upper_all(日本語): [ '日本語', 'ALMIDE' ]
concat_all([a,b,c]): abc
concat_all([]): 
join_lines: line1
line2
line3
```

### 生成 `.d.ts`

```ts
export function upper_all(xs: string[]): string[];
export function concat_all(xs: string[]): string;
export function join_lines(xs: string[]): string;
```

## 判定

- ✅ DoD 全項目クリア
- ✅ 45 tests pass
- ✅ primitive 要素の List 全種完遂 (Int / Float / Bool / String)
- ✅ UTF-8 日本語も通過
- 🟡 `string.to_upper("日本語")` が "日本語" のまま (Almide 側で Unicode uppercase 未実装っぽい) — 本 port には無関係だが記録のみ

## 次への示唆

primitive list が完了したので、次のレイヤー:

1. **Option[T]** / **Result[T, E]** — Variant ABI (tag + payload)。P1-7 の前段。null/throw への橋渡しに直結
2. **Record** — inline field layout。P1-6 の本丸、effect fn error の前提
3. **ネストされた List** (`List[List[Int]]`) — dispatch は再帰するが preamble helper は既存の合成で済む
4. **codegen bug 根本修正**

推奨: 2 (Option/Result) — Variant ABI の練習として最小かつ JS 側 API の "Promise<Result<...>>" という vision 上の約束に直結。

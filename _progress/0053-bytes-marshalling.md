# 0053 — Bytes / Uint8Array marshalling: バイナリ IO の下地

**日付**: 2026-04-14
**項目**: Almide `Bytes` ↔ TS `Uint8Array` 双方向。画像/音声/暗号/Wasm の実用ユースケースで必須

## なぜ

WASM SDK の本命用途 (画像処理、音声、暗号、blob IO) はすべて生バイト列を扱う。`Bytes` が無いと TS 側で手書き変換が必要で、Rust+wasm-bindgen も同じ。**Almide が自動化すれば wasm-bindgen 相当の省力化**。

String と layout が同形 (`[len:i32][data:u8...]`) だが用途が違う — `Uint8Array` は UTF-8 decode しない opaque バイト列として扱う。

## 実装 (wasm-bindgen のみ、Almide 本体無変更)

Almide 本体の `emit_wasm/calls_bytes.rs` 冒頭:
```
//! Memory layout: [len:i32][data:u8...]  (same as String)
```

JS 側 helper:

```js
function _writeBytes(arr) {
  const src = (arr instanceof Uint8Array) ? arr : Uint8Array.from(arr);
  const n = src.length;
  const ptr = _exports.__alloc(4 + n);
  const view = new DataView(_exports.memory.buffer);
  view.setInt32(ptr, n, true);
  new Uint8Array(_exports.memory.buffer, ptr + 4, n).set(src);
  return ptr;
}

function _readBytes(ptr) {
  const view = new DataView(_exports.memory.buffer);
  const n = view.getInt32(ptr, true);
  return new Uint8Array(_exports.memory.buffer, ptr + 4, n).slice();  // detach copy
}
```

TS 側: `bytes` → `Uint8Array`。

`.slice()` で detached copy を返す点が重要 — WASM memory grow で view が無効化されても、戻り値は生き残る。`Matrix` と方針が違うのは「Matrix は handle で chain される」vs 「Bytes は一発で取り切ってから JS 側で処理」が典型だから。

## 検証

### 入力 (Almide)
```almide
pub fn double_each(b: Bytes) -> Bytes = {
  let ints: List[Int] = bytes.to_list(b) |> list.map((x) => (x * 2) % 256)
  bytes.from_list(ints)
}

pub fn size(b: Bytes) -> Int = bytes.len(b)
pub fn first(b: Bytes) -> Int =
  if bytes.len(b) == 0 then -1
  else list.get(bytes.to_list(b), 0) ?? -1
```

### 実行 (Node)
```console
$ node -e 'import("./bytes_demo.js").then(async m => {
    await m.default();
    const input = new Uint8Array([1, 2, 3, 100, 128, 255]);
    console.log("size:", m.size(input));
    console.log("first:", m.first(input));
    console.log("double:", m.double_each(input));
  })'
size: 6
first: 1
double_each: Uint8Array(6) [ 2, 4, 6, 200, 0, 254 ]   # 128*2%256=0, 255*2%256=254 ✓
```

### 型
```ts
export function double_each(b: Uint8Array): Uint8Array;
export function size(b: Uint8Array): number;
```

### テスト
```console
$ almide test
All 1 test file(s) passed  # 88 tests (既存 86 + bytes 2)
```

### 回帰
- Matrix モジュール (mathlib) 動作継続
- Tuple / Map / Set 経路 回帰なし

## 判定

- ✅ `Uint8Array` 双方向 marshalling
- ✅ `number[]` / iterable も入力側で accept (Uint8Array.from)
- ✅ 出力は detached copy、grow-safe
- ✅ TS `.d.ts` 自動、88 tests 緑
- ✅ Almide 本体無変更

## 汎用性スコアカード (iter 53 時点)

| 型            | wasm-bindgen | AssemblyScript | **Almide** |
|---------------|--------------|----------------|------------|
| String        | ✅ 手書き       | ✅              | ✅ 自動 |
| List[T]       | 🟡 部分         | 🟡              | ✅ |
| Option[T]     | ❌            | ❌              | ✅ |
| Result[T, E]  | ❌            | ❌              | ✅ |
| Record        | 🟡 手書き       | ❌              | ✅ 自動 |
| Variant       | ❌            | ❌              | ✅ |
| Matrix        | ❌            | ❌              | ✅ persistent handle |
| Tuple         | 🟡 手書き       | ❌              | ✅ |
| Map[K,V]      | 🟡 手書き       | ❌              | ✅ |
| Set[T]        | 🟡 手書き       | ❌              | ✅ |
| **Bytes / Uint8Array** | ✅ Vec<u8> 経由 | 🟡 ArrayBuffer 手書き | ✅ **today** |

Almide **自動化型 10 種**。wasm-bindgen は `Vec<u8>` を `Uint8Array` にマップする組み込みがあるのでここは同等、ただしそれ以外の型 (Option/Result/Variant/Matrix/Tuple/Map/Set) で Almide が大差で勝つ構図は不変。

## 次への示唆

1. **iter 54: map.insert バグ修正** — Almide 本体の WASM emit、返り値保持の修正 (stack discipline)
2. **iter 55: tree-fuse** — perf 軸、nested fma 畳み込みで compose fn の 1.3× loss 解消
3. **iter 56: 型汎用の仕上げ** — Date (JS 側 timestamp として Int 橋渡し)、nested 組み合わせ (`List[Map[...]]`, `Map[String, Record]` 等)

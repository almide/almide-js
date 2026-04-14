# 0056 — Nested 型合成: `Map[String, List[Int]]` / `Map[String, Record]` 対応

**日付**: 2026-04-14
**項目**: 型汎用の深さを拡張。プリミティブ・平坦な型に限らず、ネスト型 (List of Record, Map of List, Map of Record) が自動 marshalling

## なぜ

iter 51-53 で型の **広さ** を 10 種にしたが、**深さ** は限定的。よくある TS のデータ形:

```ts
const buckets: Map<string, number[]> = ...
const ages: Map<string, Person> = ...
```

は iter 53 時点では `map_value_supported` が「プリミティブ + String」に限定されていて未対応。Map の value に List / Named (Record/Variant) / Option が来る現実ユースケースを埋める。

## 実装 (wasm-bindgen のみ)

### 1. 型シグネチャを再帰化

プリミティブ一文字の `prim_sig` を廃止し、合成型も表現できる `type_sig` に。ユニーク helper 名を衝突させない。

```almide
fn type_sig(ty) -> String = match get_kind(ty) {
  "int" => "I", "float" => "F", "bool" => "B", "string" => "S",
  "named" => "N${name}",
  "list" => "L${type_sig(inner)}",
  "option" => "O${type_sig(inner)}",
  "matrix" => "M",
  "bytes" => "Y",
  _ => "X",
}
```

`Map[String, List[Int]]` → `_writeMap_S_LI`、`Map[String, Person]` → `_writeMap_S_NPerson`。

### 2. Slot write/read を inline / ptr に分離

```almide
fn slot_is_inline(ty) -> Bool = match get_kind(ty) {
  "int" => true, "float" => true, "bool" => true, _ => false
}
```

- inline (i64 / f64 / i32 bool): 直接 `view.setBigInt64 / setFloat64 / setInt32`
- ポインタ型 (String / Named / List / Option / Matrix / Bytes): `to_wasm` で事前 ptr 化 → slot に i32 として書き込み

### 3. Pre-write phase

ネスト write (nested __alloc) は WASM memory grow を誘発する可能性があり、**外側の DataView が detach される**。
→ 外側 __alloc の **前に** 全ペアのポインタを確定する 2-phase 戦略:

```js
function _writeMap_S_LI(m) {
  const entries = [...m.entries()];
  const n = entries.length;
  // Phase 1: nested writes first (may grow WASM memory)
  const _ks = new Array(n);
  const _vs = new Array(n);
  for (let i = 0; i < n; i++) {
    _ks[i] = _writeString(entries[i][0]);
    _vs[i] = _writeListInt(entries[i][1]);
  }
  // Phase 2: outer alloc + DataView taken AFTER all nested writes done
  const ptr = _exports.__alloc(4 + n * 12);
  const view = new DataView(_exports.memory.buffer);  // safe: no more grows below
  view.setInt32(ptr, n, true);
  for (let i = 0; i < n; i++) {
    const base = ptr + 4 + i * 12;
    view.setInt32(base,     _ks[i], true);
    view.setInt32(base + 4, _vs[i], true);
  }
  return ptr;
}
```

record helper と同じ思想 (iter 15 record-passthrough の pre-write pattern)。

### 4. Set も同等に拡張

`Set[T]` も `slot_is_inline` 判定 + pre-write phase で Named / List 要素を対応。

## 検証

### 入力 (Almide)
```almide
type Person = { name: String, age: Int }

pub fn make_persons() -> List[Person] = [
  { name: "Alice", age: 30 }, { name: "Bob", age: 25 }
]

pub fn make_buckets() -> Map[String, List[Int]] =
  map.set(map.set(map.new(), "a", [1,2,3]), "b", [4,5])

pub fn make_ages() -> Map[String, Person] =
  map.set(map.new(), "alice", { name: "Alice", age: 30 })
```

### .d.ts 自動生成
```ts
export interface Person { name: string; age: number; }
export function make_persons(): Person[];
export function make_buckets(): Map<string, number[]>;
export function make_ages(): Map<string, Person>;
```

### 実行
```console
persons: [{"name":"Alice","age":30},{"name":"Bob","age":25}]
buckets: Map(2) { 'a' => [ 1, 2, 3 ], 'b' => [ 4, 5 ] }
ages:    Map(1) { 'alice' => { name: 'Alice', age: 30 } }
```

### テスト
```console
$ almide test
All 1 test file(s) passed   # 89 tests (既存 88 + nested 1)

$ # 回帰
$ mathlib: area(Circle r=2) = 12.566370614359172   # OK
```

## 判定

- ✅ `Map[K, V]` で V = List / Named / Option 対応
- ✅ `Set[T]` で T = Named / List 対応
- ✅ ユニーク helper 名 (type_sig) で衝突なし、dedup 正常
- ✅ Pre-write phase で grow-detach を安全回避
- ✅ TS `.d.ts` 自動生成、形が自然 (`Map<string, number[]>`)
- ✅ 89 tests 緑、非ネスト経路 (mathlib/tuple_test) 回帰なし

## 汎用性スコアカード更新 (iter 56 時点)

| 型 / 組合わせ                         | Almide |
|---------------------------------------|--------|
| String / Int / Float / Bool / Unit    | ✅ |
| List[T] (primitives + String + Option + Named) | ✅ |
| Option[T] (primitives + String)       | ✅ |
| Result[T, E]                          | ✅ |
| Record / Variant / Matrix / Tuple     | ✅ |
| Map[K, V] (K=prim+str, V=**+List/Option/Named**) | ✅ **iter 56** |
| Set[T] (T=prim+str+**Named**)         | ✅ **iter 56** |
| Bytes / Uint8Array                    | ✅ |
| List[Map[...]] / List[Record with nested] | ✅ 既存、一部確認済み |

Rust+wasm-bindgen で自動化されているネスト型は限定的 (HashMap<K,V> は普通に使える、ただし K/V が `JsValue` 互換でない場合は自前シリアライズ必要)。Almide は宣言だけで深さを突破。

## 次への示唆

1. **iter 57: Map[Int, Matrix]**, **Map[String, Bytes]** の拡張 - Matrix / Bytes を Map value に (今は Map value が Matrix の場合未確認、Bytes も未サポート)
2. **iter 58: Rust+wasm-bindgen 比較 再測** - iter 48/55 の改善反映、positioning narrative の再記述
3. **iter 59+: Matrix[T] f32 dtype** - 本体大改修の始動

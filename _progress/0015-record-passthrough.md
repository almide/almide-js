# 0015 — Record pass-through (P1-6 本丸)

**日付**: 2026-04-14
**項目**: P1-6 高水準型の橋渡し (record + class-like) の Record 部分

## Definition of Done

- `type Point = { x: Float, y: Float }` 等が JS object にマップ
- TS interface が `.d.ts` に `export interface Point { x: number; y: number; }` として出る
- `.js` に `_writePoint` / `_readPoint` helper が生える
- Record with String field (`{ name: String, ... }`) も動作
- 62 → 67 tests

## 実装の要点と罠

### iface の `abi` は WASM レイアウトではない

`iface.types[i].abi.fields[j].offset` は **Rust repr-c 用**。WASM では異なる:
- Rust: `String` 32 bit 上で 16 bytes (fat pointer / repr-c)
- WASM: `String` は常に 4 bytes (i32 ptr)

Record `User { name: String, email: String, age: Int, active: Bool }` を使った E2E で、abi offsets (0/16/32/40) で書き込んだら RangeError 発生 → WASM 実レイアウトと違うため。

**解決**: `wasm_byte_size(ty)` と `wasm_record_offsets(fields)` を自前で計算。`almide/crates/almide-codegen/src/emit_wasm/values.rs::byte_size` と完全一致。

```almide
fn wasm_byte_size(ty: Value) -> Int = match get_kind(ty) {
  "int"    => 8,
  "float"  => 8,
  "bool"   => 4,
  "string" => 4,
  _        => 4,
}
```

### 生成 helper パターン

```js
function _writeUser(obj) {
  // 先にポインタ型フィールドを書く (memory grow 対応)
  const _f0 = _writeString(obj.name);
  const _f1 = _writeString(obj.email);
  const ptr = _exports.__alloc(20);  // 4+4+8+4 = 20 bytes (WASM layout)
  const view = new DataView(_exports.memory.buffer);
  view.setInt32(ptr + 0, _f0, true);
  view.setInt32(ptr + 4, _f1, true);
  view.setBigInt64(ptr + 8, BigInt(obj.age), true);
  view.setInt32(ptr + 16, obj.active ? 1 : 0, true);
  return ptr;
}

function _readUser(ptr) {
  const view = new DataView(_exports.memory.buffer);
  return {
    name: _readString(view.getInt32(ptr + 0, true)),
    email: _readString(view.getInt32(ptr + 4, true)),
    age: Number(view.getBigInt64(ptr + 8, true)),
    active: view.getInt32(ptr + 16, true) !== 0,
  };
}
```

## 証拠

### テスト (62 → 67)

```console
$ almide test
test result: ok. 67 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
```

### E2E — Point (Float フィールドのみ)

```console
$ midpoint({x: 0, y: 0}, {x: 4, y: 6})
{ x: 2, y: 3 }
$ manhattan({x: 0, y: 0}, {x: 4, y: 6})
10
$ midpoint({x: -2, y: 3}, {x: 4, y: -7})
{ x: 1, y: -2 }
```

### E2E — User (String/Int/Bool 混在)

```console
$ make_user('Alice', 30)
{ name: 'Alice', email: 'Alice@example.com', age: 30, active: true }
$ format_user(u)
'Alice <Alice@example.com>, age 30, active=yes'
$ format_user({name: '田中', email: 'tanaka@ex.jp', age: 25, active: false})
'田中 <tanaka@ex.jp>, age 25, active=no'
```

### 生成 `.d.ts`

```ts
export interface User {
  name: string;
  email: string;
  age: number;
  active: boolean;
}

export function format_user(u: User): string;
export function make_user(name: string, age: number): User;
```

## 判定

- ✅ DoD 全項目クリア
- ✅ 67 tests pass
- ✅ Record(Float/Int/Bool/String) 全順列動作
- ✅ UTF-8 String フィールドも OK
- 🟡 ネスト Record (`{p: Point, ...}`) 未対応 (field type が `named` の場合)
- 🟡 Record in List / Option (`List[Point]`, `Option[User]`) 未対応

## 次への示唆

1. **Almide codegen bug 2件の根本修正** (ユーザー指示)
2. ネスト Record / Record in List / Option
3. Variant (tagged union)
4. `@import_js("fetch")` (P1-5)

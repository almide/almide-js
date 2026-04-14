# 0012 — `Option[T]` pass-through (Variant ABI 第1段 / P1-7 前哨)

**日付**: 2026-04-14
**項目**: P1-6 compound types の Variant 系、P1-7 error 橋渡しの土台

## Definition of Done

- `Option[Int | Float | Bool | String]` が JS 側で `null | T` にマップ
- Almide `Some(v)` → JS `v`、`None` → JS `null`
- JS から `null` or `undefined` を渡すと Almide は `None` 扱い
- `.d.ts` に `T | null`
- E2E で双方向検証

## Almide の Option ABI (コードから確認)

`almide/crates/almide-codegen/src/emit_wasm/expressions.rs` の `IrExprKind::OptionSome`:

- **None** → i32 ポインタ = `0` (null ポインタ)
- **Some(v)** → i32 ポインタ ≠ 0、`ptr` は **inline `[value]`** を指す (tag なし、length prefix なし)
- inner のサイズは `values::byte_size(inner_ty)`
  - Int / Float → 8
  - Bool → 4
  - String → 4 (文字列ポインタがインライン格納)

`runtime_eq.rs::compile_option_eq_i64`:
- `i32_eqz` で 0 判定、non-null なら `i64_load(0)` で値取得

"C の null pointer optimization" に相当。Rust の `Option<Box<T>>` と同じ設計。

## 実装

### `src/mod.almd`

- `ts_type` に `"option" => "${ts_type(inner)} | null"`
- `to_wasm`/`from_wasm` に `option_to_wasm` / `option_from_wasm` 分岐
- `option_to_wasm(inner, expr)` / `option_from_wasm(inner, expr)`: inner kind で helper 選択
- `is_supported_ty` + `option_inner_supported`: Int/Float/Bool/String

### 生成 JS helpers (preamble 注入)

```js
function _writeOptionInt(v) {
  if (v === null || v === undefined) return 0;
  const ptr = _exports.__alloc(8);
  new DataView(_exports.memory.buffer).setBigInt64(ptr, BigInt(v), true);
  return ptr;
}
function _readOptionInt(ptr) {
  if (ptr === 0) return null;
  return Number(new DataView(_exports.memory.buffer).getBigInt64(ptr, true));
}
// (_writeOptionFloat / _writeOptionBool / _writeOptionString も同パターン)

function _writeOptionString(v) {
  if (v === null || v === undefined) return 0;
  const sptr = _writeString(v);        // 先に中身を書いてから outer alloc
  const ptr = _exports.__alloc(4);
  new DataView(_exports.memory.buffer).setInt32(ptr, sptr, true);
  return ptr;
}
function _readOptionString(ptr) {
  if (ptr === 0) return null;
  const sptr = new DataView(_exports.memory.buffer).getInt32(ptr, true);
  return _readString(sptr);
}
```

## 証拠

### テスト (45 → 51)

```console
$ almide test
test result: ok. 51 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
```

追加 6 本: ts_type Option[Int] / Option[String]、to_wasm/from_wasm ディスパッチ、generate_dts `T | null`、generate_esm helpers 全揃い確認、is_supported_fn Option 受容。

### E2E — 実 wasm で双方向

`/tmp/opt_test.almd`:
```almide
fn try_halve(n: Int) -> Option[Int] =
  if n % 2 == 0 then Some(n / 2) else None

fn optional_greeting(name: Option[String]) -> String =
  match name {
    Some(s) => "Hi, ${s}!",
    None => "Hi, stranger!",
  }
```

生成 `.d.ts`:
```ts
export function try_halve(n: number): number | null;
export function optional_greeting(name: string | null): string;
```

```console
$ node --input-type=module -e "
    import init, { try_halve, optional_greeting } from './opt_test.js';
    await init();
    console.log('try_halve(10):', try_halve(10));
    console.log('try_halve(7):', try_halve(7));
    console.log('greeting(Some):', optional_greeting('Alice'));
    console.log('greeting(None):', optional_greeting(null));
    console.log('greeting(undefined):', optional_greeting(undefined));
    console.log('greeting(日本語):', optional_greeting('日本語'));
"
try_halve(10): 5
try_halve(7): null
greeting(Some): Hi, Alice!
greeting(None): Hi, stranger!
greeting(undefined): Hi, stranger!
greeting(日本語): Hi, 日本語!
```

## 判定

- ✅ DoD 全項目クリア
- ✅ 51 tests pass (45 → 51)
- ✅ None ↔ null / undefined の往復
- ✅ UTF-8 String 経由も動作
- ✅ Almide の Option ABI (null-ptr 最適化) が TS の union type `T | null` に自然マップ

## 次への示唆

1. **Result[T, E]** — 同様の Variant ABI、tag + payload。P1-7 `effect fn` の error 橋渡しの核。JS 側 `throw E` / `Promise.reject` に落とし込める
2. **Record** — inline field layout、offset table 管理。JS object に 1:1 マップ
3. **ネストされた Option / List** (`Option[List[Int]]`, `List[Option[String]]` 等) — 既存 dispatch は再帰的にすでに動くはず、テストで確認
4. codegen bug 根本修正

推奨: 1 (Result) が P1-7 直結で、vision §1 の `effect fn` 橋渡しへの道筋を最短化する。

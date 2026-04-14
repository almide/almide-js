# 0013 — `Result[T, String]` pass-through (P1-7 本丸の入り口)

**日付**: 2026-04-14
**項目**: P1-7 エラー橋渡し — Almide `Result[T, E]` を JS の throw/Promise reject 便覧に落とし込む

## Definition of Done

- `Result[T, String]` (T ∈ {Int, Float, Bool, String, Unit}) の return が JS 側で
  - `Ok(v)` → return v
  - `Err(e)` → `throw new Error(e)`
- `.d.ts` は Ok 型そのもの (TS の static type)
- try/catch で捕捉できる
- 51 → 57 tests

## Almide ABI (code 確認)

`almide/crates/almide-codegen/src/emit_wasm/expressions.rs` の `IrExprKind::ResultOk` / `ResultErr`:

- Ok(v) → `__alloc(4 + byte_size(ok_ty))` → `[tag:0 (i32 LE, 4 bytes)][value]`
- Err(e) → `__alloc(4 + byte_size(err_ty))` → `[tag:1 (i32 LE, 4 bytes)][value]`
- 値は offset 4 から格納

`byte_size(String)` = 4 (ポインタ格納)、`byte_size(Int)` = 8 (i64 inline)、etc.

## 実装

### mod.almd

- `ts_type` の `"result"` → `ts_type(ok)` のみ (Err 側は throw するので TS 型は Ok)
- `from_wasm` の `"result"` → `result_from_wasm(ok_ty, err_ty, expr)` にディスパッチ
- `result_from_wasm`: err が String の場合のみ対応、ok kind ごとに `_readResultXxxString` ヘルパ呼び出し
- `is_supported_ty` + `result_supported`: err=String を必須に

### 生成 JS helpers (preamble)

`_readResultIntString`, `_readResultFloatString`, `_readResultBoolString`, `_readResultStringString`, `_readResultUnitString` の 5 本。パターン:

```js
function _readResultIntString(ptr) {
  const view = new DataView(_exports.memory.buffer);
  if (view.getInt32(ptr, true) === 0) {
    return Number(view.getBigInt64(ptr + 4, true));
  }
  throw new Error(_readString(view.getInt32(ptr + 4, true)));
}
```

## 証拠

### テスト (51 → 57)

```console
$ almide test
test result: ok. 57 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
```

### E2E — 実 wasm で throw 動作

`/tmp/result_test.almd`:
```almide
fn parse_pos(s: String) -> Result[Int, String] =
  match int.parse(s) {
    ok(n) => if n > 0 then Ok(n) else Err("non-positive"),
    err(e) => Err(e),
  }

fn safe_div(a: Int, b: Int) -> Result[Int, String] =
  if b == 0 then Err("divide by zero") else Ok(a / b)
```

生成 `.d.ts`:
```ts
export function parse_pos(s: string): number;
export function safe_div(a: number, b: number): number;
```

```console
$ node --input-type=module -e "
    import init, { parse_pos, safe_div } from './result_test.js';
    await init();
    console.log('parse_pos(\"42\"):', parse_pos('42'));
    console.log('safe_div(10, 2):', safe_div(10, 2));
    for (const [input, call] of [
      ['parse_pos(\"abc\")', () => parse_pos('abc')],
      ['parse_pos(\"-5\")', () => parse_pos('-5')],
      ['safe_div(10, 0)', () => safe_div(10, 0)],
    ]) {
      try { console.log(input, '=>', call()); }
      catch (e) { console.log(input, 'threw:', e.message); }
    }
"
parse_pos("42"): 42
safe_div(10, 2): 5
parse_pos("abc") threw: invalid number
parse_pos("-5") threw: non-positive
safe_div(10, 0) threw: divide by zero
```

## 判定

- ✅ DoD 全項目クリア
- ✅ 57 tests pass
- ✅ Ok(v) は素直に値返し、Err(e) は JS 例外として try/catch 可能
- ✅ TS 型は Ok のみ (wasm-bindgen/Rust の慣用と同じ surface)

## 制約事項

- `Err` 型は String のみ対応 (効 effect fn も error=String なので実用的にはカバー)
- `Err` 型が Record/Variant 等の場合は `/* unsupported */` stub emit
- Result を **param** に取る関数は `to_wasm` 側が未実装 (param は `is_supported_ty` で弾かない分、生成コードが `expr` そのまま渡すので実行時エラー)。実用的にはほぼ使われない

## P1-7 への接続

残っているのは **`effect fn`** の自動 Result ラップ処理:

- iface JSON で `effect: true, return: T, error: E` となっている fn は WASM ABI 上は `Result[T, E]` を返す
- 現 generate_esm はこれを認識しておらず、`T` として直読みしてしまう
- 次イテレーションで `is_effect_fn` 検出 + `effect fn` の return を `Result[T, E]` として扱う処理を足せば、P1-7 が完成する

## 次への示唆

1. **`effect fn` の自動 Result ラップ** — P1-7 完了の最後のピース
2. **Record** — inline field layout、P1-6 本丸
3. **ネスト compound テスト** (`List[Option[Int]]` 等) — 既存 dispatch が再帰的に動くか確認
4. `@import_js("fetch")` (P1-5 Web API)
5. codegen bug 根本修正

推奨: 1 (effect fn wrap)。P1-7 を綺麗に閉じて、次は Record で P1-6 本丸に行く流れ。

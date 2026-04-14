# 0014 — `effect fn` 自動 Result ラップ (P1-7 完全版)

**日付**: 2026-04-14
**項目**: P1-7 エラー橋渡し完成 — iface の `effect: true` を検出して ABI の Result を自動 unwrap

## Definition of Done

- `effect fn foo(..) -> T` な関数が JS 側で:
  - happy path: T を直接 return (unwrap 済)
  - error path: `throw new Error(e)` で表面化
- `.d.ts` は `T` (Result ラッパー露出なし)
- 純粋 fn は従来通り
- 57 → 62 tests

## 背景

iface JSON:
```json
{
  "name": "read_config",
  "params": [{"name": "path", "type": {"kind": "string"}}],
  "return": {"kind": "string"},
  "effect": true,
  "error": {"kind": "string"}
}
```

WASM の実 return は i32 ptr to `Result[String, String]` (= `[tag][value]`)。iface の `return: T / error: E` は意味的契約であって ABI ではない。

## 実装

`src/mod.almd` に `effective_return(fn_val)` を追加:

```almide
fn effective_return(fn_val: Value) -> Value = {
  let is_effect = json.as_bool(json.get(fn_val, "effect") ?? json.from_bool(false)) ?? false
  if is_effect then {
    let ok_ty = json.get(fn_val, "return") ?? json.null()
    let default_err = json.object([("kind", json.from_string("string"))])
    let err_ty = json.get(fn_val, "error") ?? default_err
    json.object([
      ("kind", json.from_string("result")),
      ("ok", ok_ty),
      ("err", err_ty),
    ])
  } else {
    json.get(fn_val, "return") ?? json.null()
  }
}
```

`is_supported_fn` / `generate_dts` の sigs / `generate_esm` の fn_blocks で `return` の代わりに `effective_return` を使うよう 3 箇所差し替え。

Result 系の既存 `ts_type` / `from_wasm` 経路がそのまま活きるので、個別に effect 分岐ロジックを増やす必要なし。

## 証拠

### テスト (57 → 62)

```console
$ cd almide-wasm-bindgen && almide test
test result: ok. 62 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
```

追加 5 本:
- effective_return が effect fn を Result でラップ
- effective_return が pure fn は素通し
- generate_esm が effect fn を `_readResultStringString(...)` で呼ぶ
- generate_dts が effect fn return を T (string) として出す
- Unit return の effect fn は `_readResultUnitString`、TS は `void`

### E2E — deterministic throw

`/tmp/effect2.almd`:
```almide
effect fn parse_int_checked(s: String) -> Int = {
  int.parse(s)!
}
```

生成 `.d.ts`:
```ts
export function parse_int_checked(s: string): number;
```

生成 JS wrapper:
```js
export function parse_int_checked(s) {
  if (!_exports) throw new Error('almide-wasm-bindgen: call init() before parse_int_checked()');
  return _readResultIntString(_exports.parse_int_checked(_writeString(s)));
}
```

```console
$ node --input-type=module -e "
    import init, { parse_int_checked, pure_add } from './effect2.js';
    await init();
    console.log('parse_int_checked(\"42\"):', parse_int_checked('42'));
    console.log('pure_add(10, 20):', pure_add(10, 20));
    try { parse_int_checked('abc'); } catch (e) { console.log('threw:', e.message); }
"
parse_int_checked("42"): 42
pure_add(10, 20): 30
threw: invalid number
```

## 判定

- ✅ DoD 全項目クリア
- ✅ 62 tests pass
- ✅ effect fn がそのまま JS の throw-based API になる
- ✅ `.d.ts` は unwrapped T のみ露出
- ✅ P1-7 実質完成 (source map でのスタック復元は別層 / 別 iter)

## 補足観察

`read_config(path: String) -> String` の effect fn が `fs.read_text!` を使う場合、**WASI シム** (現 almide-wasm-bindgen は stub 全 0) が実際の IO を実現しないため、`fs.read_text` は success empty を返す。これは本 port の問題ではなく、実 IO のために WASI import を実装する別タスクが必要。

## 次への示唆

1. **Record** — inline field layout + offset table、P1-6 本丸
2. **ネスト compound テスト** — `List[Option[Int]]`, `Option[List[Int]]` 等が dispatch 再帰で自然に動くか
3. **WASI 実装の最小** — `fd_write` で console.log 出力、`fd_read` で stdin 対応 (effect fn の真価)
4. **browser 実機検証** (P1-2 残り)
5. **codegen bug 根本修正**

推奨: 1 (Record) が P1-6 完成への直接的前進。

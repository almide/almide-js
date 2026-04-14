# 0004 — `wasm_bindgen.generate_package_json` 本実装

**日付**: 2026-04-14
**項目**: P1-4 npm publish 導線 (package.json 生成部分、Almide 側 port)

## Definition of Done

- `almide-wasm-bindgen/src/mod.almd` の `generate_package_json(module_name, version) -> String` が実動する
- npm が受け入れる最小 package.json を出す: `name` / `version` / `type: module` / `main` / `types` / `files[]`
- 空 version を渡すと `0.1.0` にデフォルトされる
- `json.parse` で戻せる (形式妥当性)
- `almide test` で全テスト緑

## 実装

`almide-wasm-bindgen/src/mod.almd`:

```almide
fn generate_package_json(module_name: String, version: String) -> String = {
  let v = if version == "" then "0.1.0" else "${version}"
  "{\n" +
  "  \"name\": \"${module_name}\",\n" +
  "  \"version\": \"${v}\",\n" +
  "  \"type\": \"module\",\n" +
  "  \"main\": \"${module_name}.js\",\n" +
  "  \"types\": \"${module_name}.d.ts\",\n" +
  "  \"files\": [\"${module_name}.js\", \"${module_name}.d.ts\", \"${module_name}.wasm\"]\n" +
  "}\n"
}
```

`almide-wasm-bindgen/spec/wasm_bindgen_test.almd` に 17 テスト追加 (ts_type / to_wasm / from_wasm / generate_package_json 3本)。

## 証拠

```console
$ cd almide-wasm-bindgen && almide test
...
test tests::__test_almd_ts_type_maps_int_to_number ... ok
test tests::__test_almd_version_is_not_empty ... ok

test result: ok. 17 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s

All 1 test file(s) passed
```

`generate_package_json("hello", "0.1.0")` の出力例:
```json
{
  "name": "hello",
  "version": "0.1.0",
  "type": "module",
  "main": "hello.js",
  "types": "hello.d.ts",
  "files": ["hello.js", "hello.d.ts", "hello.wasm"]
}
```

## 副産物 — 発見した Almide codegen バグ

`if/then/else` の片方が String リテラル、もう片方が &str param の時、&str → String の coercion が落ちる。

**再現**:
```almide
fn f(version: String) -> String = {
  let v = if version == "" then "0.1.0" else version
  v
}
```

生成 Rust:
```rust
let v: String = if almide_eq!(version.clone(), "".to_string())
  { "0.1.0".to_string() }
  else { version };   // ← error[E0308]: expected String, found &str
```

**期待**:
`else { version.to_string() }` または両者揃って `&str` を使う。

**ワークアラウンド** (現仕様で通る書き方):
- `else "${version}"` — 文字列補間を経由すると String に変換される

**報告すべき場所**: `almide/crates/almide-codegen/` の if-expression codegen、特に branch 型統一の coercion ロジック。`param: String` は内部的に `&str` で渡ってくるが、`let v: String = if ... else param` の統一型が String の時、else 側を `param.to_string()` に落とし込む必要がある。

## 判定

- ✅ DoD 全項目クリア
- ✅ 17 テスト pass
- 🟡 発見した codegen バグは別途 Almide 本体側で修正推奨

## 次への示唆

次の最小単位:
- **`generate_dts`** を本実装 (Int/Float/Bool/String/Unit のみ、v0.1 スコープ) — `ts_type` ヘルパは既に実装・テスト済み、あとは iface.functions を walk するだけ
- または **`generate_esm`** (こちらは長いが外部依存なし)

`generate_dts` の方が小さいので次はこれ。

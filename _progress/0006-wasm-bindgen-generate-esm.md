# 0006 — `wasm_bindgen.generate_esm` 本実装 (v0.1 完成)

**日付**: 2026-04-14
**項目**: P1-1 / P1-2 / P1-6 — ESM glue ポート完了、`almide-wasm-bindgen` が v0.1 で `generate.mjs` を完全置換できる状態に。

## Definition of Done

- `generate_esm(iface_json, module_name) -> String` が実装され、init() / WASI shim / `_writeString` / `_readString` / per-fn wrapper を含む完全な ESM を吐く
- 実 `hello.wasm` を Almide 生成 ESM 経由で Node から呼び出し、Int/Float/Bool/String (UTF-8) が全て正しく通る
- 27 → 32 tests でリグレッションなし
- `generate.mjs` 出力との diff が **コメント差分のみ** (実行コード一致)

## 実装

`src/mod.almd` の `generate_esm`:
- 静的プリアンブル (init, WASI shim, string helpers) を `List[String]` で定義、`${module_name}` のみ URL に interpolate
- `iface.functions |> list.filter(is_supported_fn) |> list.flat_map(emit_fn_block)` で wrapper を並べる
- 各 fn block:
  - `js_params = params |> list.map(name) |> list.join(", ")`
  - `wasm_args = params |> list.map((p) => to_wasm(...))` で Int→BigInt, String→_writeString 等
  - Return は `from_wasm(ret, call)`、Unit は drop

## 証拠

### テスト

```console
$ almide test
test result: ok. 32 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
All 1 test file(s) passed
```

`generate_esm` テスト 5 本追加:
- ヘッダ + init + WASI + string helpers 存在
- `greet` wrapper が `_readString(_exports.greet(_writeString(name)))` 構造
- `add(a,b)` が `Number(_exports.add(BigInt(a), BigInt(b)))` 構造
- `is_positive` が bool 比較 `!== 0`
- `main` をスキップ

### E2E — Almide 生成 ESM で実 wasm を動かす

```console
$ almide compile almide-js/examples/hello/hello.almd --json > /tmp/iface.json
$ cp almide-js/examples/hello/dist/hello.wasm /tmp/esm_test/
$ almide run almide-wasm-bindgen/examples/esm_demo.almd /tmp/iface.json hello > /tmp/esm_test/hello.js
$ cd /tmp/esm_test && node --input-type=module -e "
    import init, { greet, add, scale, is_positive } from './hello.js';
    await init();
    console.log('greet:', greet('world'));
    console.log('greet 日本語:', greet('日本語'));
    console.log('add(3,4):', add(3, 4));
    console.log('scale(2.5):', scale(2.5));
    console.log('is_positive(-5):', is_positive(-5));
    console.log('is_positive(7):', is_positive(7));
"
greet: Hello, world!
greet 日本語: Hello, 日本語!
add(3,4): 7
scale(2.5): 5
is_positive(-5): false
is_positive(7): true
```

**Almide 製 ESM が実 .wasm を完全動作させた**。UTF-8 も通過。

### `generate.mjs` との diff

差分は全て cosmetic:
- ヘッダ "almide-wasm-bindgen" vs "almide-js"
- エラーメッセージの "almide-wasm-bindgen:" prefix
- いくつかの inline explanatory comment (generate.mjs 側のみ)
- 末尾改行

実行コードに差分なし。

## 判定

- ✅ DoD 全項目クリア
- ✅ 32 テスト pass
- ✅ E2E 実動作確認 (Int/Float/Bool/String + UTF-8)
- ✅ P1-1, P1-2 (Node), P1-6 (primitive + String) の Almide-native 実装完了
- `almide-wasm-bindgen` は v0.1 スコープで実用可能。次は lander 統合で CLI 化するか、List[T] へ進むか。

## 次への示唆

候補:
1. **`generate_package` 統合 API** (`{ esm, dts, pkg }` を一発で返す) + fs 書き出し — これで `almide-js/src/generate.mjs` を shim 化 (内部で `almide run` 呼ぶだけ) できる
2. **lander `--target wasm` フラグ** を追加、wasm ビルド + wasm_bindgen.generate_* を呼ぶ path を wire — ユーザーは `almide-lander --target wasm --lang js hello.almd` で完結
3. **List[Int] pass-through** — ABI (Almide の list layout) 確認 + generate.mjs 先行 + 後で port
4. codegen bug 修正 (if/else branch &str→String coercion)

**推奨**: 次は 2 (lander `--target wasm` wire-up)。これで Almide の vision §0.5 のアーキテクチャが具体化し、`almide-js/src/generate.mjs` をリプレースする経路が最短になる。

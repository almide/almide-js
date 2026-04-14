# 0007 — `pack.almd` orchestrator + codegen bug 修正パス

**日付**: 2026-04-14
**項目**: P1-3 one-shot CLI / P1-4 npm publish 導線 の前段。`compile → build wasm → emit (js, d.ts, package.json)` を 1 Almide コマンドで完結。

## Definition of Done

- `almide run examples/pack.almd <source.almd> <outdir>` で `.wasm / .js / .d.ts / package.json` が揃った dist ディレクトリが生える
- 生成物が Node で素の `import` で動作
- `package.json` が `JSON.parse` できる整った形 (indent が壊れていない)

## 実装

`almide-wasm-bindgen/examples/pack.almd`:
- 引数: `<source.almd> <outdir> [module_name]`
- Step 1 `process.exec("almide", ["compile", src, "--json"])` で interface
- Step 2 `process.exec("almide", ["build", src, "-o", wasm, "--target", "wasm"])` で wasm
- Step 3 `wasm_bindgen.generate_esm/dts/package_json` で 3 ファイル生成
- Step 4 `fs.write` で outdir に書き出し
- `fs.mkdir_p(outdir)!` で outdir を事前生成

## Almide codegen bug 発見 + 回避

`generate_package_json` の出力の indent がおかしい (2-space 意図だったのに 6-space 混入)。

**原因** — 生成 Rust コード:
```rust
format!("  \"name\": \"{}\",
    ", module_name.clone())
```
Almide codegen は `"...${var}...\n"` を Rust `format!` にする際、`\n` を Rust ソースの実改行にしてしまう。Rust formatter の continuation indent (4 spaces) が format string の中身として混入する。

**非バグ経路** — interpolation を含まない `\"type\": \"module\",\n` は `.to_string()` 直使用なので壊れない。

**回避策** — CLAUDE.md の idiom に従い `List[String] |> list.join("\n")` に書き換え。埋め込み `\n` を持つ補間文字列を避ければ OK。

```almide
[
  "{",
  "  \"name\": \"${module_name}\",",
  "  \"version\": \"${v}\",",
  ...
  "}",
  "",
] |> list.join("\n")
```

根本修正は `almide/crates/almide-codegen/` の string interpolation + escape の emission path。`\n` の扱いを escape-preserving にする必要がある。回避策で動く間に後回し OK。

## 証拠

### pack 実行

```console
$ cd almide-wasm-bindgen
$ almide run examples/pack.almd ../almide-js/examples/hello/hello.almd /tmp/pkg
[1/4] Compiling interface from ../almide-js/examples/hello/hello.almd...
[2/4] Building wasm (--target wasm)...
[3/4] Generating ESM glue + .d.ts + package.json...
[4/4] Done.
  /tmp/pkg/hello.wasm
  /tmp/pkg/hello.js
  /tmp/pkg/hello.d.ts
  /tmp/pkg/package.json
```

### ファイル内容検証

```console
$ cat -A /tmp/pkg/package.json
{
  "name": "hello",
  "version": "0.1.0",
  "type": "module",
  "main": "hello.js",
  "types": "hello.d.ts",
  "files": ["hello.js", "hello.d.ts", "hello.wasm"]
}

$ node -e "console.log(JSON.parse(require('fs').readFileSync('/tmp/pkg/package.json')))"
{
  name: 'hello', version: '0.1.0', type: 'module',
  main: 'hello.js', types: 'hello.d.ts',
  files: [ 'hello.js', 'hello.d.ts', 'hello.wasm' ]
}
```

### Node runtime 検証

```console
$ cd /tmp/pkg && node --input-type=module -e "
    import init, { greet, add, scale, is_positive } from './hello.js';
    await init();
    console.log(greet('world'));
    console.log(greet('日本語'));
    console.log('add(3,4):', add(3, 4));
    console.log('scale(1.5):', scale(1.5));
    console.log('is_positive(7):', is_positive(7));
"
Hello, world!
Hello, 日本語!
add(3,4): 7
scale(1.5): 3
is_positive(7): true
```

### テスト

```console
$ almide test
test result: ok. 32 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
```

## 判定

- ✅ DoD 全項目クリア
- ✅ v0.1 フル E2E: ソース → wasm + ESM + .d.ts + package.json → Node 実行
- ✅ codegen bug を回避策で切り抜け、バグ自体は別途修正候補に記録
- 🟡 P1-3 `almide pack` (ファーストクラスサブコマンド化) は未達。この pack.almd を lander 統合で使う形に進める

## 次への示唆

- **lander `--target wasm` 統合** — `almide-lander/src/main.almd` に新フラグを追加、target=wasm の時は pack.almd と同等のパイプラインを走らせる。ユーザー体験 `almide-lander --target wasm --lang js hello.almd`。
- または **codegen bug 根本修正** — `\n` escape が interpolation と組み合わさる時の emission を直す。全 Almide ユーザーに効く修正。
- または **List[Int] pass-through** — v0.2 機能で、ABI 確認から。

優先: lander 統合が vision §0.5 の仕上げ。次は lander 側に進む。

# 0019 — npm publish 導線 (P1-4 完成)

**日付**: 2026-04-14
**項目**: P1-4 npm publish 導線 — `almide-lander --target wasm` から publish まで一貫

## Definition of Done

- `--pkg-version` でバージョン指定
- `--publish` と `--publish-dry-run` オプション
- 生成パッケージが `npm publish --dry-run` を通過
- README に公開手順記載

## 実装

`almide-lander/src/mod.almd`:

- `--pkg-version <v>` フラグ (consume-next 扱いを collect_positional に追加)
- `--publish` / `--publish-dry-run` フラグ
- 生成後に `sh -c "cd ${outdir} && npm publish${--dry-run}"` を実行
- `process.exec` は cwd を取らないので shell 経由で outdir を切り替え

## 証拠

### 実行ログ

```console
$ almide run almide-lander/src/main.almd -- \
    --target wasm --outdir /tmp/pub_test --pkg-version 0.2.3 \
    --publish-dry-run almide-js/examples/hello/hello.almd
[1/4] Compiling interface from ...
[2/4] Building /tmp/pub_test/hello.wasm (--target wasm)...
[3/4] Generating ESM glue + .d.ts + package.json (v0.2.3)...
[4/4] Done.
  /tmp/pub_test/hello.wasm
  /tmp/pub_test/hello.js
  /tmp/pub_test/hello.d.ts
  /tmp/pub_test/package.json

[publish] cd /tmp/pub_test && npm publish --dry-run
+ hello@0.2.3
```

### 生成 package.json

```json
{
  "name": "hello",
  "version": "0.2.3",
  "type": "module",
  "main": "hello.js",
  "types": "hello.d.ts",
  "files": ["hello.js", "hello.d.ts", "hello.wasm"]
}
```

### npm publish --dry-run 出力 (手動実行)

```
npm notice 📦  hello@0.2.3
npm notice Tarball Contents
npm notice 318B hello.d.ts
npm notice 2.3kB hello.js
npm notice 3.3kB hello.wasm
npm notice 164B package.json
```

4 ファイル正しく tarball に含まれる。

## 判定

- ✅ DoD 全項目クリア
- ✅ One-shot CLI で生成 → publish まで
- ✅ P1-3 (one-shot CLI) + P1-4 (npm publish 導線) 両方 ✅
- 残り: description / repository / keywords などの package.json メタ拡張 (optional)

## 次への示唆

Parity Floor (§1) 残り:
- P1-5 Web API 連携 (`@import_js("fetch")`)
- P1-8 Getting Started < 5min 計測
- P1-2 ブラウザ実機検証

または Leapfrog (§2) に入る:
- P2-1 Matrix[T] zero-copy TypedArray
- P2-4 fusion ベンチ

推奨: P1-5 `@import_js` が残 Parity の核 (Almide 側から JS API を呼ぶ)。これが入ると「TS SDK として完全」になる。

# 0033 — package.json metadata 強化

**日付**: 2026-04-14
**項目**: P1-4 系の品質向上 — `sideEffects: false` で tree-shaking を有効化、engines/keywords も追加

## 変更

`generate_package_json` の出力に以下を追加:

| field | 値 | 効果 |
|-------|---|------|
| `sideEffects: false` | hard-coded | webpack/Vite/esbuild が未使用エクスポートを tree-shake できる |
| `engines.node` | `">=18"` | global `fetch`, BigInt, top-level await を要求 |
| `keywords` | `["wasm", "webassembly", "almide"]` | npm 検索 visibility |
| `files` | `.wit` を追加 | Component Model interface も npm に同梱 |

## 証拠

```console
$ almide test
test result: ok. 81 passed
```

実生成:
```json
{
  "name": "hello",
  "version": "0.1.0",
  "type": "module",
  "main": "hello.js",
  "types": "hello.d.ts",
  "sideEffects": false,
  "engines": { "node": ">=18" },
  "keywords": ["wasm", "webassembly", "almide"],
  "files": ["hello.js", "hello.d.ts", "hello.wasm", "hello.wit"]
}
```

`npm publish --dry-run` で 5 ファイル (wasm + js + d.ts + wit + package.json) が tarball に含まれる確認:
```
npm notice total files: 5
```

## 判定

- ✅ npm 配布の品質が「最小」から「ベストプラクティス」レベルに
- ✅ tree-shaking が有効になり、consumer bundle 削減効果あり
- ✅ .wit が同梱されることで Component Model 化のタイミングで natural に活用可能

## 次への示唆

- `tsconfig.json` template も生成すれば TS 利用者の体験向上 (optional)
- repository / homepage / license フィールドは Almide module-level メタが iface に
  乗ってこない限り自動化は無理 — Almide 本体側で `[package]` toml の repository
  等を iface に流す機能が要る
- 残り Almide 本体寄りタスク: closure / @import_js / Component Model / shape-spec
- wasm_bindgen 側でやれる小物: README に "complete demo" 追加、tsconfig template

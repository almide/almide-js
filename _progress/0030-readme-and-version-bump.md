# 0030 — README + version 整備 (28 iter の成果反映)

**日付**: 2026-04-14
**項目**: ドキュメント整合 — README が iter 0 時点の "v0.0 scaffold" のまま残っていたのを実装現状に合わせて更新

## 変更

### `almide-wasm-bindgen/README.md`
- "v0.0 scaffold" → "v0.1 production-usable" 表記に
- ABI/型マッピング表を実装範囲に合わせて拡充 (List 全種 / Option / Result / Variant / Matrix)
- npm publish workflow を `--publish` / `--pkg-version` 反映
- Status を ✅/❌ 一覧 (15項目) で見える化
- パフォーマンス節を追加 (matmul 4.81×, Rust比 2.04×, バイナリ 3.7× smaller)
- examples/ 一覧を追加 (hello / bench / browser / pack)

### `almide-wasm-bindgen/almide.toml`
- description フィールド追加

### `almide-wasm-bindgen/src/mod.almd`
- `version()` を `"0.0.1"` → `"0.1.0"` に bump

### `almide-js/src/generate.mjs`
- ヘッダコメントを **DEPRECATED / reference only** に明示
- 推奨 path として `almide-lander --target wasm` を案内

## 証拠

```console
$ almide test
test result: ok. 77 passed
```

## 判定

- ✅ 28 イテレーションの成果がドキュメントから読み取れる状態に
- ✅ "v0.0 scaffold" の誤表記を撤回
- ✅ `almide-js/src/generate.mjs` の役割を明確化 (Node-only fallback)

## 次への示唆

P1/P2 の残件:
- closure 橋渡し (P1-6 唯一残)
- `@import_js` (P1-5 / compiler 拡張)
- ndarray 比較ベンチ
- Almide 本体に matrix.fma 提案

P3 系は本体 compiler 待ち (jco transpile の 3 ギャップ)。

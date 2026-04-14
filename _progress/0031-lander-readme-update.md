# 0031 — almide-lander README に `--target wasm` 追記

**日付**: 2026-04-14
**項目**: ドキュメント整合 — lander README が iteration 8 で追加した `--target wasm` を未記載

## 変更

`almide-lander/README.md`:

- "21 言語" → **"21 languages plus npm/Wasm"** に位置づけ更新
- Usage 例に `--target wasm --outdir dist` / `--pkg-version` / `--publish` / `--publish-dry-run` を追加
- "How it works" 図を 2 系統 (--lang vs --target wasm) に分岐表示
- Architecture 図に **almide-wasm-bindgen** library を追加

## 証拠

E2E 動作リグレッション確認:

```console
$ almide run src/main.almd -- --target wasm --outdir /tmp/final_check hello.almd
[3/4] Generating ESM glue + .d.ts + .wit + package.json (v0.1.0)...
[4/4] Done.
  /tmp/final_check/hello.wasm
  /tmp/final_check/hello.js
  /tmp/final_check/hello.d.ts
  /tmp/final_check/hello.wit
  /tmp/final_check/package.json

$ node --input-type=module -e "
    import init, { greet, add } from './hello.js';
    await init();
    console.log(greet('iter 31'));
    console.log('add(40, 2):', add(40, 2));
"
Hello, iter 31!
add(40, 2): 42
```

## 判定

- ✅ lander README が WASM 対応を documented
- ✅ Architecture 図に 3 リポ全部出る
- ✅ E2E 動作維持

## 次への示唆

ドキュメント整合は一段落。残るは:
- 真の追加機能: closure 橋渡し / `@import_js` (両方とも Almide 本体寄り)
- depend 待ちでないもの: ndarray 比較ベンチ拡張、JSDoc 自動生成、SourceMap 追加

または `/loop` を一旦止めてユーザー指示を仰ぐタイミング — 30+ イテレーション
連続で進めて主要マイルストーンは大体打った。

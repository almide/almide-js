# 0008 — `almide-lander --target wasm` 統合

**日付**: 2026-04-14
**項目**: P1-3 one-shot CLI — lander が wasm ターゲットを持つ段階。vision §0.5 の Architecture 具体化。

## Definition of Done

- `almide run almide-lander/src/main.almd -- --target wasm --outdir <dir> <source.almd>` で完結
- lander が `wasm_bindgen` ライブラリを正しくインポートして使える
- 21 native 言語ルートは影響を受けない (既存の `--lang python` 等が壊れない)
- 生成物を Node で実行して動作確認

## 実装

### `almide-lander/almide.toml`
`wasm_bindgen` 依存を追加 (一時的に `file://` URL、GitHub push 後は https に差し替え):

```toml
[dependencies]
bindgen = { git = "https://github.com/almide/almide-bindgen.git" }
# TODO(post-publish): swap file:// to https://github.com/almide/almide-wasm-bindgen.git
wasm_bindgen = { git = "file:///Users/o6lvl4/workspace/github.com/almide/almide-wasm-bindgen" }
```

### `almide-lander/src/main.almd`
`--target` フラグ解析 + 早期 dispatch を追加:

```almide
let target = lander.find_flag(args, "--target")
...
if target == "wasm" then {
  lander.run_wasm_target(args)
  process.exit(0)
}
```

### `almide-lander/src/mod.almd`
- `collect_positional` に `--target` を "consume-next" 扱いで追加
- `run_wasm_target(args)` effect fn を追加
  - `outdir` resolve → `fs.mkdir_p` → `almide compile --json` → `almide build --target wasm` → `wasm_bindgen.generate_esm/dts/package_json` → `fs.write` 3本
  - pack.almd と同等の 4 ステップだが lander の arg parser を使う

## 証拠

### lander 経由で実行

```console
$ cd almide-lander
$ almide run src/main.almd -- --target wasm --outdir /tmp/pkg2 ../almide-js/examples/hello/hello.almd
[1/4] Compiling interface from ../almide-js/examples/hello/hello.almd...
[2/4] Building /tmp/pkg2/hello.wasm (--target wasm)...
[3/4] Generating ESM glue + .d.ts + package.json...
[4/4] Done.
  /tmp/pkg2/hello.wasm
  /tmp/pkg2/hello.js
  /tmp/pkg2/hello.d.ts
  /tmp/pkg2/package.json
```

### 生成物を Node で実行

```console
$ cd /tmp/pkg2 && node --input-type=module -e "
    import init, { greet, add } from './hello.js';
    await init();
    console.log(greet('lander'));
    console.log(greet('日本語'));
    console.log('add(10,20):', add(10, 20));
"
Hello, lander!
Hello, 日本語!
add(10,20): 30
```

### Type check

```console
$ almide check src/main.almd && almide check src/mod.almd
No errors found
No errors found
```

## アーキテクチャ到達点

vision §0.5 の将来像が実運用段階に入った:

```bash
almide-lander --lang python mylib.almd       # ← 21言語 native FFI (既存)
almide-lander --target wasm --lang js mylib.almd  # ← WASM + JS/TS (今回)
almide-lander --target component mylib.almd  # ← Component Model (未実装、Frontier)
```

現時点で `--target wasm` は `--lang` なしでも js を自動 emit する (将来 `--lang ts` 等の分岐を追加)。

## 制約事項

- `wasm_bindgen` 依存が `file://` URL のため、この状態では他のマシンで clone しても通らない
- GitHub publish 後に `almide.toml` の URL を差し替える必要あり
- これ以外のユーザー体験上の欠点はない

## 判定

- ✅ DoD 全項目クリア
- ✅ lander から完結した 1 コマンドで npm publish 可能なパッケージが生える
- ✅ vision §0.5 のアーキテクチャが「紙の計画」から「動くコード」に昇格
- 🟡 `file://` URL は暫定。GitHub push 後に差し替え必要

## 次への示唆

`almide-wasm-bindgen` v0.1 スコープ + lander 統合がこれで完了。次の小さな前進候補:

1. **`--target wasm --lang ts` で .d.ts 重視の出力** — `.js` を省略して `.d.ts` + .wasm のみ吐く、TS 専用 SDK 消費形
2. **List[Int] pass-through** — v0.2 機能 (P1-1 残り)、ABI 確認から
3. **`Option<T>` / `Result<T, E>` の橋渡し** (P1-7 前哨)
4. **`@import_js("fetch")`** サポート (P1-5) — Almide から Web API を呼ぶ
5. **codegen bug 根本修正** — 2件溜まっている

優先: 2 (List[Int]) が vision P1-1 残りの核。次はここに進むべき。

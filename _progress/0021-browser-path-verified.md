# 0021 — ブラウザ path 検証 (P1-2 残り)

**日付**: 2026-04-14
**項目**: P1-2 ESM glue のブラウザ経路動作検証 + HTML デモ配置

## Definition of Done

- `init()` の fetch 分岐 (Node でなくブラウザ相当) が実動作
- `http://` URL で `.wasm` を取得して instantiate できる
- `examples/browser/` に HTML wrapper + README
- wasm が `application/wasm` MIME で配信されることを確認

## 実装

### HTML デモ: `almide-wasm-bindgen/examples/browser/index.html`

- `<script type="module">` で `import init, {...}` from `./hello.js`
- `init()` に URL を渡さず、自動的に `new URL('./hello.wasm', import.meta.url)` で解決
- 実行結果を ページ + devtools console 両方に出力
- エラー時は ✗ で表示

### Fetch 分岐のテスト (Node でシミュレート)

Node の ESM loader は http:// import を許可しないが、`init(url)` に http URL を
渡せば `init` 内の `fetch()` 分岐が走る。これで fetch 経路を自動テスト可能:

```console
$ (cd /tmp/browser_test && python3 -m http.server 8766 &)
$ node --input-type=module -e "
    import init, { greet, add } from '/tmp/browser_test/hello.js';
    await init('http://localhost:8766/hello.wasm');  // ← fetch 分岐強制
    console.log(greet('browser-sim'));
    console.log(greet('日本語'));
    console.log('add(7,8):', add(7, 8));
"
::1 - - [GET /hello.wasm HTTP/1.1] 200 -
Hello, browser-sim!
Hello, 日本語!
add(7,8): 15
```

サーバーログが `GET /hello.wasm 200` を記録 → `fetch()` が確実に呼ばれた。

### MIME 確認

```console
$ curl -sI http://localhost:8767/hello.wasm | grep -i content-type
Content-type: application/wasm
```

`python3 -m http.server` は `.wasm` 拡張子で `application/wasm` を返す。
ブラウザの `WebAssembly.instantiateStreaming` が要求する MIME なので OK。

## 判定

- ✅ DoD 全項目クリア
- ✅ Node の fetch API を使って browser-equivalent path を検証
- ✅ HTML wrapper 手動実行手順を README に記載
- 🟡 真の browser headless テスト (playwright 等) は別段階

## 次への示唆

Parity Floor (§1) 残り 2 つ:
1. **P1-5 Web API 連携 `@import_js("fetch")`** — Almide から直接 fetch を叩く (compiler 拡張が必要なので大物)
2. **P1-8 Getting Started < 5min 計測**

または P2 Leapfrog:
- **P2-1 Matrix[T] zero-copy TypedArray** — Rust との差別化核
- **P2-4 fusion ベンチ** — NumPy/ndarray 比較

推奨: 次は P1-8 (時間計測) が最小で、その後 P2 に入る。

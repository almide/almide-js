# 0047 — P1-5 `@import_js` 相当: JS→WASM 双方向連携

**日付**: 2026-04-14
**項目**: P1-5 Web API 連携 — `@extern(wasm, "module", "name")` で宣言した import を
lander 経由で自動 JS shim に、host が `init(url, { module: { name: cb } })` で注入できる形にする

## 方針の再設計

初案では `@import_js("mod", "name")` 糖衣を Almide 本体 parser に追加したが、
**revert**。理由:

- Almide 本体には既に一般形 `@extern(target, module, function)` があり、`@import_js` は
  その target=wasm 固定版の二重書き
- 次に `@import_python`, `@import_deno`... と増えると parser に N 個 alias が並ぶ (YAGNI)
- 糖衣層は言語コアでなく **JS 向けバインディング層 (almide-wasm-bindgen)** で提供した方が
  責務が正しい

## 本体に残した最小変更

`crates/almide-tools/src/interface.rs`:

```rust
pub struct FunctionExport {
    // ... 既存フィールド ...
    #[serde(skip_serializing_if = "Option::is_none")]
    pub import: Option<ImportRef>,  // NEW
}

pub struct ImportRef {
    pub module: String,
    pub name: String,
}
```

- `@extern(wasm, ...)` 付き fn は interface JSON に `import: { module, name }` として出る
- 非 `pub` でも import fn は常に interface に含める (host 契約だから)

これで wasm-bindgen 以外の consumer (jco, Python wasm importer など) からも
universal に読める universal 表現を出せる。

## almide-wasm-bindgen 側

`src/mod.almd` の `generate_esm`:

```almide
let is_import = (f) => json.get(f, "import") ?? json.null() != json.null()
let supported = fns |> list.filter((f) => not is_import(f) and is_supported_fn(f))
let js_imports = fns |> list.filter((f) => is_import(f))
```

- supported (exports) と imports を分離
- `init(wasmUrl, jsImports = {})` に第 2 引数を追加
- `_buildJsImports(user)` を per-fn に emit:

```js
function _buildJsImports(user) {
  const out = {};
  if (!out["js"]) out["js"] = {};
  out["js"]["log_i64"] = (a0) => {
    const cb = user?.["js"]?.["log_i64"];
    if (typeof cb !== "function") {
      throw new Error("almide-wasm-bindgen: missing import 'js.log_i64' — supply it via init(url, { js: { log_i64: (...) => ... } })");
    }
    cb(Number(a0));   // ← from_wasm で WASM→JS 変換
  };
  ...
}
```

- 各 param は `from_wasm` で WASM→JS 変換 (`i64 → Number`, `f64 → number`, bool → boolean)
- 戻り値は `to_wasm` で JS→WASM 変換
- 欠落時は source-line 付きエラーを投げる
- `imports = { wasi_snapshot_preview1: wasi, ..._buildJsImports(jsImports) }`

## 検証

### 入力 (Almide)

```almide
@extern(wasm, "js", "log_i64")
fn js_log(x: Int) -> Unit

@extern(wasm, "js", "random")
fn js_random() -> Float

pub fn roll() -> Int = {
  js_log(1)
  float.to_int(js_random() * 100.0)
}

pub fn double(x: Int) -> Int = x + x
```

### lander 実行

```console
$ almide run src/main.almd -- --target wasm --outdir /tmp/js_demo_out /tmp/js_import_demo.almd
[1/4] Compiling interface from /tmp/js_import_demo.almd...
[2/4] Building /tmp/js_demo_out/js_import_demo.wasm (--target wasm)...
[3/4] Generating ESM glue + .d.ts + .wit + package.json (v0.1.0)...
[4/4] Done.
```

### 正常系

```js
import init, { roll, double } from "./js_import_demo.js";

await init(undefined, {
  js: {
    log_i64: (x) => console.log("[js]", x),  // WASM 側からの呼び出し
    random:  () => 0.42,
  },
});

roll()       // → 42    (log_i64(1) 呼ばれ、random() = 0.42 → 42)
double(7)    // → 14
```

### missing import

```console
$ await init();  // jsImports 未渡し
$ m.roll();
Error: almide-wasm-bindgen: missing import 'js.log_i64' — supply it via init(url, { js: { log_i64: (...) => ... } })
```

### 回帰

```console
$ almide test  # almide本体
All 201 test file(s) passed

$ cd almide-wasm-bindgen && almide test
All 1 test file(s) passed

$ # import 無しのモジュール (spec/mathlib.almd)
$ area({tag:"Circle",_0:2.0}) → 12.566370614359172  # 回帰なし
```

## 判定

- ✅ Almide 本体は `interface.rs` の小変更のみ (責務が正しい場所)
- ✅ `@extern(wasm, "js", ...)` で宣言 → interface JSON → JS shim 自動生成の一気通貫
- ✅ primitive imports (Int/Float/Bool/Unit) の marshalling 動作
- ✅ missing imports は host にヘルプ付きエラー
- ✅ 既存 import-なしモジュール (mathlib 等) 回帰なし
- ✅ wasm-opt の `--enable-simd -O3` 通過後も import section 保持
- ✅ P1-5 着地 → **P1 完全クリア (8/8)**

## 制約

- **ポインタ型 import 未対応**: String / List / Record を param/return に取る import は
  iter 48+ で対応。lifetime (string alloc の生存期間) 設計が要
- **複数 module**: `js` 以外の import module (例: `env`) も宣言できるが、現状 `js` を
  想定した命名ガイドのみ README で示す
- **同期のみ**: JS callback が async の場合は戻り値が Promise になり、WASM 側が
  `f64` を期待していると NaN 化する。将来的には `async fn` 対応が必要

## 次への示唆

1. **String import marshalling**: `_readString` はあるので params 側は容易、return は
   `_writeString` + lifetime 管理
2. **Chain 攻撃 (次の本命)**: P1 が揃ったので P2 に舵。Persistent handle API で
   境界越え cost を構造的に削る
3. **Matrix[T] f32 dtype**: 本体改修、chain bench 逆転の切り札

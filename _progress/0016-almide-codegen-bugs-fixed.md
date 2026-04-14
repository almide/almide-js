# 0016 — Almide codegen bugs 2件 根本修正

**日付**: 2026-04-14
**項目**: 蓄積していた codegen bug の根本修正 (vision の「次の一手」候補)

## 修正した 2 件

### Bug A: `if/else` で String 分岐に `&str` 混入

```almide
fn f(version: String) -> String = {
  let v = if version == "" then "0.1.0" else version
  v
}
```

生成 Rust (修正前):
```rust
fn f(version: &str) -> String {
    let v: String = if almide_eq!(version.clone(), "".to_string())
        { "0.1.0".to_string() } else { version };  // ← error E0308
```

Almide は `version: String` パラメータを Rust 側で `&str` として受け取る (不要な alloc 回避)。
だが `if` 式の型は `String`、片方のブランチは `String` リテラル (`.to_string()` 済)、
もう片方は `&str` 参照 — 型不一致でコンパイル失敗。

### Bug B: `"..${var}..\n"` interpolation で continuation indent 混入

```almide
"  \"name\": \"${module_name}\",\n"
```

生成 Rust (修正前):
```rust
format!("  \"name\": \"{}\",
    ", module_name.clone())
```

`\n` 文字が Rust ソースの実改行として emit され、`format!` の文字列リテラル続行行の
先頭に Rust formatter の continuation indent (4 spaces) が追加。結果、ランタイムの
format 文字列の中に余計な空白が入る。`assert_eq!` や `println!` のマクロ引数でも同じ。

## 修正箇所

`almide/crates/almide-codegen/src/walker/expressions.rs`

### Bug A 修正

- `IrExprKind::If` アーム内で `expr.ty == Ty::String` かつ Rust target の場合、
  各ブランチを `coerce_to_owned_string` に通す
- 新規ヘルパ `coerce_to_owned_string(rendered, expr)`:
  - 式が `IrExprKind::Var` of `Ty::String` または空 Block の tail がそれ
  - → レンダ結果を `.to_string()` で包む
  - Rust の `.to_string()` は owned String 上でも idempotent (clone になるだけ)

```rust
let (then_content, else_content) = if matches!(ctx.target, super::super::pass::Target::Rust)
    && matches!(expr.ty, Ty::String) {
    (
        coerce_to_owned_string(&then_content, then),
        coerce_to_owned_string(&else_content, else_),
    )
} else {
    (then_content, else_content)
};
```

### Bug B 修正

- `IrExprKind::StringInterp` の `IrStringPart::Lit` escape に `\n` / `\t` / `\r` を追加
- `IrExprKind::RustMacro` の `LitStr` 引数 escape にも同じ 3 つを追加 (同じ症状)

```rust
.replace('\\', "\\\\")
.replace('"', "\\\"")
.replace('\n', "\\n")   // 追加
.replace('\t', "\\t")   // 追加
.replace('\r', "\\r")   // 追加
.replace('{', "{{")
.replace('}', "}}")
```

## 検証

### 再現ケース両方通過

```console
$ almide run /tmp/bug1.almd
0.1.0
1.0

$ almide run /tmp/bug2.almd
{
  "name": "hello",
  "version": "hello"
}
```

### Almide 本体 test suite (201 ファイル)

```console
$ almide test
All 201 test file(s) passed
```

heredoc / interpolation / assert_eq 周りのテストも全て緑。

### wasm-bindgen (port 先)

```console
$ cd almide-wasm-bindgen && almide test
test result: ok. 67 passed; 0 failed
```

### 回避策の削除

`generate_package_json` で Bug A を避けるために入れていた `"${version}"` を
`version` に戻した。自然な書き方で通るようになった。

## Bug B を発見・修正したプロセス

1. 初期修正は `StringInterp::Lit` のみ
2. `spec/lang/string_test.almd` で heredoc interpolation テスト 2 件が赤
3. 生成 Rust 確認 — `assert_eq!(msg, "x = 10\n        y = 20\n...")` に 8 spaces 混入
4. `IrExprKind::RustMacro` の LitStr 引数で別 escape が使われていた
5. そちらにも同じ escape を適用 → 全テスト緑

## 次への示唆

これで vision の「codegen bug 根本修正」が ✅ になる。次の自然な候補:
1. ネスト compound (`List[Option[Int]]`, `List[Point]` 等) — dispatch 再帰の正当性確認
2. Variant (tagged union) — `ok(_)/err(_)` / `Some(_)/None` 以外のユーザー定義 Variant
3. `@import_js("fetch")` (P1-5 Web API)
4. 最小 WASI 実装 (effect fn の実 IO)

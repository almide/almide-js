# 0032 — JSDoc 自動生成 (TS hover docs 改善)

**日付**: 2026-04-14
**項目**: P1-1 のドキュメント品質向上 — `.d.ts` の各 export に Almide signature + effect throws hint

## Definition of Done

- 各 export function の上に `/** ... */` JSDoc コメントが出る
- JSDoc には Almide 言語スタイルの signature を記載 (`fn`/`effect fn`、`Int`/`Float`/`Matrix`/`List[T]` 等)
- effect fn には `@throws` ヒント
- VS Code hover で開発者が即座に Almide 側の意図を読める

## 実装

`src/mod.almd`:

- `almide_type_str(ty) -> String` — Almide 言語スタイルで型を render
  - `int` → `Int`, `list[int]` → `List[Int]`, `option[string]` → `Option[String]`, `result[T,E]` → `Result[T, E]`, `named` → 名前そのまま
- `almide_fn_signature(fn_val) -> String` — `effect fn name(p: T) -> R` 形式に組立
- `generate_dts` の sigs ループを `flat_map` に変えて、各 fn の前に JSDoc 行を emit

## 証拠

### tests (77 → 80)

```console
$ almide test
test result: ok. 80 passed; 0 failed
```

### hello.d.ts

```ts
export default function init(wasmUrl?: string | URL | Request): Promise<void>;

/**
 * Almide signature: `fn greet(name: String) -> String`
 */
export function greet(name: string): string;
/**
 * Almide signature: `fn add(a: Int, b: Int) -> Int`
 */
export function add(a: number, b: number): number;
/**
 * Almide signature: `fn scale(x: Float) -> Float`
 */
export function scale(x: number): number;
/**
 * Almide signature: `fn is_positive(x: Int) -> Bool`
 */
export function is_positive(x: number): boolean;
```

### effect2.d.ts (effect fn 含む)

```ts
/**
 * Almide signature: `effect fn parse_int_checked(s: String) -> Int`
 * @throws if the effect fn returned an error (Result.Err).
 */
export function parse_int_checked(s: string): number;
/**
 * Almide signature: `fn pure_add(a: Int, b: Int) -> Int`
 */
export function pure_add(a: number, b: number): number;
```

VS Code 等 TS-aware editor ではマウスホバーで上記 JSDoc がポップアップ。
TS 側は単に `number` だが、Almide の `Int` であることが見える + effect fn は throws する可能性が告知される。

## 判定

- ✅ DoD 全項目クリア
- ✅ 80 tests pass
- ✅ JSDoc 内容が Almide 型システムを正確に映し、effect 性質も伝達
- ✅ 開発者体験の地味だが大きい改善

## 次への示唆

- VS Code 拡張側で `<source.almd> jump-to-definition` を実装すれば、JSDoc から元の Almide ソースへ飛べる (vscode-almide のタスク)
- Source map 出力 (P1-7 の last mile) — エラースタックが Almide ソース行にマップ
- ユーザー定義のドキュメンテーションコメントをサポート (Almide 側で `///` doc comment が iface.json に乗れば自動転載できる)

# 0035 — `tsc --strict` 検証 + ts_check 例

**日付**: 2026-04-14
**項目**: 生成 `.d.ts` が TS strict 通過することの実証

## Definition of Done

- 生成 `.d.ts` が `tsc --strict` でエラー 0
- discriminated union (`Shape`) の narrowing が効く
- 構造型チェックで誤った値構造を拒否
- 再現可能な ts_check 例を保存

## 実装

`examples/full_demo/ts_check/`:
- `tsconfig.json` — strict mode 設定 (target es2022, bundler resolution)
- `use.ts` — 基本 import + 型推論ハッピーパス
- `narrow.ts` — discriminated union narrowing + `@ts-expect-error` 検証
- `README.md` — 再現手順

## narrow.ts の核心

```ts
import { area, type Shape } from '../dist/full_demo.js';

function describe(s: Shape): string {
  switch (s.tag) {
    case 'Circle':
      return `circle r=${s._0}`;        // ✓ Circle に _0 あり
    case 'Square':
      return `square ${s._0}x${s._0}`;
    case 'Empty':
      // @ts-expect-error — Empty has no _0 field
      return `empty ${s._0}`;            // ✓ TS が拒否することを ts-expect-error で検証
  }
}

// @ts-expect-error — Circle requires _0
const bad: Shape = { tag: 'Circle' };    // ✓ TS が拒否
```

## 結果

```console
$ npm install --no-save typescript
$ ./node_modules/.bin/tsc --project tsconfig.json
$ echo $?
0
```

`@ts-expect-error` が「期待されるエラーが本当に起きた」ことを TS に確認させる。
両方の `@ts-expect-error` が **未マッチ** だった場合、tsc は別途 "Unused
'@ts-expect-error' directive" エラーを出すので、実際に narrowing/構造チェック
が走っていることが確認される。

## 判定

- ✅ 生成 `.d.ts` が strict TS 通過
- ✅ Variant の TS 標準 narrowing が効く
- ✅ Record 構造の missing field チェックが効く
- ✅ ts_check が CI に組み込める形

## 価値

vision §0 "TS を知っていれば書ける" の TS 部分の品質保証:
- 自動生成型が TS の typechecker と完全互換
- 開発者が `import` した瞬間、IDE / CI で間違い検出が走る
- "branded type" や custom validator なしで言語標準の機能が使える

## 次への示唆

- ts_check を `npm test` 風の wrapper に
- VS Code 拡張から `<source.almd>` ホバーで型情報を表示
- generate_dts に `interface` の `readonly` 修飾追加 (immutable ヒント) — optional

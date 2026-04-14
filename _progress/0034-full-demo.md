# 0034 — full_demo example (全機能 integration test)

**日付**: 2026-04-14
**項目**: ドキュメント / smoke test — 単一モジュールで全型カバー

## 動機

30+ イテレーションで実装した全型・全機能を 1 ファイルでカバーするデモが欲しい:
- 整合性確認 (どこかが壊れたら気付ける)
- README に貼れる "Almide で書いたものが TS でこう見える" 一覧
- 新規貢献者向けの最小起点

## 成果物

`almide-wasm-bindgen/examples/full_demo/`:
- `full_demo.almd` — 12 関数で全型を網羅 (record / variant / option / list / matrix / effect fn / nested record)
- `run.mjs` — assertion 形式で 16 件の結果を ✓/✗ 表示
- `README.md` — 期待出力付きの再現手順

## カバー範囲

| カテゴリ | 関数 |
|---|---|
| primitives | `add_int`, `flip`, `upper` |
| optional | `try_div` |
| effect / throw | `safe_parse` |
| lists | `sum` (Int), `reverse_strs` (String), `drop_nones` (Option[Int]) |
| nested record | `lighten` (Color), `box_label` (Box has Color field) |
| variants | `area` (Circle / Square / Empty) |
| matrix zero-copy | `double_mat` |

## 検証

```console
$ cd examples/full_demo && almide run ../../../almide-lander/src/main.almd -- \
    --target wasm --outdir dist full_demo.almd
$ node run.mjs
✓ add_int(40, 2): 42
✓ flip(true): false
✓ upper("hello"): "HELLO"
✓ try_div(10, 3): 3
✓ try_div(10, 0): null
✓ safe_parse("42"): 42
✓ safe_parse("abc") threw: "invalid number"
✓ sum([1..5]): 15
✓ reverse_strs: ["c","b","a"]
✓ drop_nones: [1,3,5]
✓ lighten: {"r":0.5,"g":0.25,"b":0.125}
✓ box_label: "apple (200g)"
✓ area Circle 3: true
✓ area Square 4: 16
✓ area Empty: 0
✓ double_mat data: [2,4,6,8]
✓ double_mat is Float64Array view: true

done.
```

**16/16 PASS**

## 生成物サイズ

- full_demo.wasm: 5,997 bytes (12関数 + Color/Box/Shape 型)
- full_demo.js:   15,493 bytes (string/list/option/record/variant/matrix の全 helper 入り)
- full_demo.d.ts: 2,065 bytes (全 interface + JSDoc)

15KB の JS で wasm 経由のアクセスが完全に提供される。

## 判定

- ✅ 全機能 ✓ パス
- ✅ README/landing 用の "Almide できることの一覧" として使える
- ✅ 今後の機能追加で regression catch する canonical テスト

## 次への示唆

- このデモを CI に入れる (Almide 本体 / lander の PR で run.mjs が通るか)
- TS strict mode で `tsc` を走らせて型エラーゼロ確認 (tsconfig template 必要)
- VS Code 拡張で `.almd` から生成された `.d.ts` への jump-to-def を実装

# 0026 — nested Record field 対応 (P1-6 完全版)

**日付**: 2026-04-14
**項目**: P1-6 Record の named / matrix / list / option / string フィールド — 完全 recursive 対応

## Definition of Done

- `type Line = { start: Point, end: Point, label: String }` のように record が別 record をフィールドに持つ場合が動く
- `{ lines: List[Line], width: Int }` のように List of Record も OK
- TS interface が nested を正しく宣言
- primitive only record (Point 等) は引き続き動く

## 実装

### `src/mod.almd` の refactor

1. 新 helper `record_field_is_inline(ty)` — int/float/bool のみ inline、他は pointer
2. `record_field_ty_supported` を拡張: named / matrix / list / option も受容 (recursive に `list_inner_supported` 等をチェック)
3. `emit_record_helpers` を dispatch 方式に refactor:
   - inline field: 従来通り `setBigInt64/setFloat64/setInt32` で直接書き込み
   - pointer field: pre-alloc で `to_wasm(ty, obj.f)` を評価 → `_fN` に保持 → 外側 alloc 後に `view.setInt32(ptr+off, _fN, true)` で記録
   - read も同様: `from_wasm(ty, "view.getInt32(ptr+off, true)")` で再帰 dispatch

これにより `String` だけでなく `named` / `matrix` / `list[*]` / `option[*]` がレコードフィールドで使える。

## 証拠

### テスト (77 維持、既存壊れず)

```console
$ almide test
test result: ok. 77 passed; 0 failed
```

### E2E

```almide
type Point = { x: Float, y: Float }
type Line = { start: Point, end: Point, label: String }
type Canvas = { lines: List[Line], width: Int }

fn make_line(x1: Float, y1: Float, x2: Float, y2: Float, lbl: String) -> Line =
  { start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, label: lbl }

fn line_length(l: Line) -> Float = {
  let dx = l.end.x - l.start.x
  let dy = l.end.y - l.start.y
  (if dx < 0.0 then 0.0 - dx else dx) + (if dy < 0.0 then 0.0 - dy else dy)
}

fn canvas_label(c: Canvas) -> String =
  "canvas ${int.to_string(c.width)}px, ${int.to_string(list.len(c.lines))} lines"
```

生成 `.d.ts`:
```ts
export interface Point { x: number; y: number; }
export interface Line { start: Point; end: Point; label: string; }
export interface Canvas { lines: Line[]; width: number; }

export function make_line(x1: number, y1: number, x2: number, y2: number, lbl: string): Line;
export function line_length(l: Line): number;
export function canvas_label(c: Canvas): string;
```

Node runtime:
```console
make_line(0,0,3,4,'axis') = {"start":{"x":0,"y":0},"end":{"x":3,"y":4},"label":"axis"}
line_length(그) = 7
line_length({start:{x:1.5,y:2.5}, end:{x:4.5,y:6.5}}) = 7   # |3|+|4|=7
canvas({lines:[l,l,l], width:800}) = "canvas 800px, 3 lines"
```

## 判定

- ✅ DoD 全項目クリア
- ✅ P1-6 完全版: primitive / String / List / Option / Result / Record / nested Record / Matrix / Variant 全対応
- 🟡 Closure (関数値を JS に渡す) のみ未対応 — これは別層

## 次への示唆

P1 & P2 の大物は大体ついた:
- P1-5 `@import_js` のみ残 (compiler 拡張)
- P2-3 shape-spec は compiler 側先行待ち
- P2-4 fusion ベンチ続き: Rust+ndarray 直接比較

P3 Frontier に移行もあり:
- P3-1 Component Model 出力 (`almide build --target component`)
- P3-2 WIT 生成

推奨: **Rust+ndarray+wasm-bindgen 比較** — vision §0 の "Rust に勝つ" を数値で示す決定的データ。次回やる価値が高い。

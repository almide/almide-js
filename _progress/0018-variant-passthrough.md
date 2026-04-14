# 0018 — Variant (user-defined tagged union) pass-through

**日付**: 2026-04-14
**項目**: P1-6 compound types の最後 — ユーザー定義 Variant

## Definition of Done

- `type Shape = Circle(Float) | Rect(Float, Float) | Origin` のような variant が
  JS 側で discriminated union として扱える
- `.d.ts` に `export type Shape = { tag: "Circle"; _0: number } | ...` を出す
- Unit case (`Origin`) も正しく扱う
- 69 → 72 tests

## Almide Variant ABI

`emit_wasm/calls.rs:248` と `mod.rs:244` (variant_info) から:
- 値は i32 ポインタ to `[tag:i32][payload...]`
- `tag` = case index (0, 1, 2, ...)
- `payload` = 各 case の tuple fields を sequential layout (offset 4 から)
- 総 alloc = 全 case の中の最大 (任意の値が入るため)

## JS surface 設計

**Discriminated union with positional fields**:
```ts
export type Shape =
  | { tag: "Circle"; _0: number }
  | { tag: "Rect"; _0: number; _1: number }
  | { tag: "Origin" };
```

- `tag` は case 名 (文字列リテラル型で TS narrowing が効く)
- Unit case は tag だけ
- 複数 payload は `_0`, `_1`, ... の positional フィールド

## 実装

`almide-wasm-bindgen/src/mod.almd`:

- `variant_case_fields(c)` / `variant_case_size(c)` / `variant_alloc_size(cases)` — WASM レイアウト計算
- `variant_supported(tdef)` — 全 case の全 payload field が primitive なら true
- `emit_variant_type(tdef)` — TS discriminated union 生成
- `emit_variant_helpers(tdef)` — `_writeX`/`_readX`: タグでブランチ
- `generate_dts` / `generate_esm` で type kind に応じて record/variant 分岐

### `_writeShape` 例
```js
function _writeShape(obj) {
  const ptr = _exports.__alloc(20);  // max across cases
  const view = new DataView(_exports.memory.buffer);
  if (obj.tag === "Circle") {
    view.setInt32(ptr, 0, true);
    view.setFloat64(ptr + 4, obj._0, true);
    return ptr;
  }
  if (obj.tag === "Rect") {
    view.setInt32(ptr, 1, true);
    view.setFloat64(ptr + 4, obj._0, true);
    view.setFloat64(ptr + 12, obj._1, true);
    return ptr;
  }
  if (obj.tag === "Origin") {
    view.setInt32(ptr, 2, true);
    return ptr;
  }
  throw new Error("Unknown Shape tag: " + obj.tag);
}
```

### `_readShape` 例
```js
function _readShape(ptr) {
  const view = new DataView(_exports.memory.buffer);
  const tag = view.getInt32(ptr, true);
  switch (tag) {
    case 0: return { tag: "Circle", _0: view.getFloat64(ptr + 4, true) };
    case 1: return { tag: "Rect", _0: view.getFloat64(ptr + 4, true), _1: view.getFloat64(ptr + 12, true) };
    case 2: return { tag: "Origin" };
    default: throw new Error("Unknown Shape tag: " + tag);
  }
}
```

## 証拠

### テスト (69 → 72)

```console
$ almide test
test result: ok. 72 passed; 0 failed
```

追加:
- `generate_dts emits discriminated union for variant`
- `generate_esm emits _writeX / _readX for variant with tag dispatch` — alloc 20 bytes
- `variant_supported rejects variant with compound payload`

### E2E

```almide
type Shape =
  | Circle(Float)
  | Rect(Float, Float)
  | Point_

fn area(s: Shape) -> Float = match s {
  Circle(r) => 3.14159 * r * r,
  Rect(w, h) => w * h,
  Point_ => 0.0,
}
```

生成 `.d.ts`:
```ts
export type Shape =
  | { tag: "Circle"; _0: number }
  | { tag: "Rect"; _0: number; _1: number }
  | { tag: "Point_" }
;

export function area(s: Shape): number;
export function describe(s: Shape): string;
```

```console
$ node --input-type=module -e "
    import init, { area, describe } from './var_test.js';
    await init();
    console.log('area Circle 3:', area({ tag: 'Circle', _0: 3.0 }));
    console.log('area Rect 4x5:', area({ tag: 'Rect', _0: 4.0, _1: 5.0 }));
    console.log('area Point:', area({ tag: 'Point_' }));
    console.log('describe Circle 2.5:', describe({ tag: 'Circle', _0: 2.5 }));
"
area Circle 3: 28.274309999999996   # π * 9
area Rect 4x5: 20
area Point: 0
describe Circle 2.5: circle r=2.5
```

## 判定

- ✅ DoD 全項目クリア
- ✅ 72 tests pass
- ✅ TS narrowing が効くタグ付き union
- ✅ Unit case / 多引数 case 両対応

## 制約

- Payload field は primitive (Int/Float/Bool/String) のみ
- Named-typed payload (Variant 中の Record 等) は未対応

## 次への示唆

P1 系はほぼ完成。残りは:
1. **nested Record field** (`{pt: Point, ...}` — record with named field)
2. **最小 WASI 実装** — effect fn の実 IO
3. `@import_js("fetch")` (P1-5)
4. **ブラウザ実機検証** (P1-2 残り)
5. **npm publish 導線** (P1-4、`almide-lander` CLI 化)

推奨: 5 (npm publish) が vision §1 Parity Floor の ✅ 化に直結。lander の
`--target wasm` はもうあるので、あとは npm publish 手順の整備だけ。

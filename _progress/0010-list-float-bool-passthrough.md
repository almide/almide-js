# 0010 — `List[Float]` + `List[Bool]` pass-through (v0.2 第2段)

**日付**: 2026-04-14
**項目**: P1-1 残り — primitive 要素の List 全種対応 (Int/Float/Bool)

## Definition of Done

- `List[Float]` / `List[Bool]` が input/output 両方向で通る
- `.d.ts` が `number[]` / `boolean[]` を出す
- 空リスト OK
- 39 → 42 tests

## 実装

`almide-wasm-bindgen/src/mod.almd`:

- `list_to_wasm` / `list_from_wasm` のディスパッチに `float` / `bool` を追加
- `list_inner_supported` に `float` / `bool` を追加
- `generate_esm` preamble に `_writeListFloat` / `_readListFloat` / `_writeListBool` / `_readListBool` を追加

ABI:
- Float: `[len:i32 LE][f64 LE * len]` — `setFloat64`/`getFloat64`、byte_size=8
- Bool: `[len:i32 LE][i32 LE * len (0/1)]` — `setInt32`/`getInt32`、byte_size=4

## 証拠

### テスト (39 → 42)

```console
$ almide test
test result: ok. 42 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
```

追加 3 本:
- to_wasm/from_wasm の list[float] / list[bool] ディスパッチ
- generate_esm が _writeListFloat / _readListFloat / setFloat64 / _writeListBool / _readListBool を含む
- generate_dts が `number[]` / `boolean[]` を出す

### E2E — 実 wasm で往復

```almide
fn sum_f(xs: List[Float]) -> Float = list.fold(xs, 0.0, (a, b) => a + b)
fn scale_all(xs: List[Float], k: Float) -> List[Float] = xs |> list.map((x) => x * k)
fn all_positive(xs: List[Int]) -> Bool = xs |> list.all((x) => x > 0)
fn flip(bs: List[Bool]) -> List[Bool] = bs |> list.map((b) => not b)
```

```console
$ node --input-type=module -e "
    import init, { sum_f, scale_all, all_positive, flip } from './list_fb.js';
    await init();
    console.log('sum_f([1.5,2.5,3]):', sum_f([1.5, 2.5, 3.0]));
    console.log('scale_all([1,2,3], 2.5):', scale_all([1.0, 2.0, 3.0], 2.5));
    console.log('all_positive([1,2,3]):', all_positive([1, 2, 3]));
    console.log('all_positive([1,-2,3]):', all_positive([1, -2, 3]));
    console.log('flip([true,false,true]):', flip([true, false, true]));
    console.log('flip([]):', flip([]));
"
sum_f([1.5,2.5,3]): 7
scale_all([1,2,3], 2.5): [ 2.5, 5, 7.5 ]
all_positive([1,2,3]): true
all_positive([1,-2,3]): false
flip([true,false,true]): [ false, true, false ]
flip([]): []
```

### 生成 `.d.ts`

```ts
export function sum_f(xs: number[]): number;
export function scale_all(xs: number[], k: number): number[];
export function all_positive(xs: number[]): boolean;
export function flip(bs: boolean[]): boolean[];
```

## 判定

- ✅ DoD 全項目クリア
- ✅ 42 tests pass
- ✅ primitive 要素の List は全て対応完了 (Int / Float / Bool)
- 残るは List[String] (要素がポインタ、要素も再帰 marshal が必要)

## 次への示唆

小さい次候補:
1. **List[String]** — 要素 4-byte i32 ポインタ、各ポインタ先は `[len][utf8]`。再帰が必要なので List[Int/Float/Bool] より 1 段複雑
2. **Option[T]** / **Result[T, E]** — Variant 的 ABI の練習。effect fn の error chain (P1-7) の前段
3. **Record** — inline layout、field offset、P1-6 の本丸

推奨: 2 (Option[T]) — ABI 理解が P1-7 にも効く。もしくは 1 で Primitive 完遂してから。

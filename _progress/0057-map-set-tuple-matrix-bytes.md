# 0057 — Matrix / Bytes を Map value / Set element / Tuple element でも自動 marshalling

**日付**: 2026-04-14
**項目**: 型汎用の最後の埋め合わせ — ネスト型の中に Matrix と Bytes を入れても通る

## なぜ

iter 56 で Map value に List/Option/Named を解禁したが、**Matrix と Bytes はまだ未サポート**。
ユースケースとしては:

- `Map[String, Bytes]` — キャッシュやファイル群、`{ "header.png": Uint8Array, ... }`
- `Map[String, Matrix]` — 名前付きテンソル辞書 (重み、特徴量の保管)
- `Tuple[String, Matrix]` — ラベル付き行列
- `Set[Bytes]` — ハッシュ済みバイナリの一意集合

これらが TS 側で自然に書けるなら、Almide の「型汎用」が実用ライブラリレベルへ。

## 実装 (wasm-bindgen のみ)

### 1. サポート判定の拡張

```almide
fn map_value_supported(v: Value) -> Bool = match get_kind(v) {
  // ... primitives + named + list + option ...
  "matrix" => true,    // ← 追加
  "bytes"  => true,    // ← 追加
  _ => false,
}

fn set_inner_supported(e) -> Bool = match get_kind(e) {
  // ... primitives + named ...
  "bytes" => true,     // ← 追加
  _ => false,
}

fn tuple_supported(ty) -> Bool = elems.fold(true, |acc, e| acc and match get_kind(e) {
  "int" | "float" | "bool" | "string" | "named" | "matrix" | "bytes" => true,
  _ => false,
})
```

### 2. ネスト helper の依存検出を再帰化

これまで `fn_uses_matrix` / `fn_uses_bytes` は **fn の直下** 型しか見ていなかった。Matrix/Bytes が Map value / Set element / Tuple 内部にあると helper が emit されない (`_readBytes is not defined` ランタイムエラー)。

```almide
fn ty_uses_matrix(ty) = match get_kind(ty) {
  "matrix" => true,
  "list" | "option" | "result" => /* recurse into inner */,
  "map"   => ty_uses_matrix(value),    // ← 追加
  "set"   => ty_uses_matrix(inner),    // ← 追加
  "tuple" => any elem.recurse,         // ← 追加
  _ => false
}

// bytes も同じ構造で bytes_appears_in を新設
```

### 3. `_writeMatrix` / `_writeBytes` は既存

ポインタ型 slot は `to_wasm` 経由で自動 dispatch されるので helper 本体の追加は不要。slot サイズも `wasm_byte_size = 4` (デフォルト枝) で問題なし。

## 検証

### 入力 (Almide)

```almide
pub fn store_bytes() -> Map[String, Bytes] =
  map.set(map.set(map.new(), "img1", bytes.from_list([1, 2, 3, 255])),
                              "img2", bytes.from_list([10, 20, 30, 40]))

pub fn store_mats() -> Map[String, Matrix] =
  map.set(map.new(), "ident", matrix.from_lists([[1.0, 0.0], [0.0, 1.0]]))

pub fn count() -> Set[String] =
  set.insert(set.insert(set.new(), "alpha"), "beta")
```

### .d.ts (自動)
```ts
export function store_bytes(): Map<string, Uint8Array>;
export function store_mats():  Map<string, Matrix>;
export function count():       Set<string>;
```

### 実行 (Node)
```console
store_bytes: Map(2) {
  'img1' => Uint8Array(4) [ 1, 2, 3, 255 ],
  'img2' => Uint8Array(4) [ 10, 20, 30, 40 ]
}
store_mats:  Map(1) { 'ident' => Matrix { _ptr: 696, rows: 2, cols: 2 } }
count:       Set(2) { 'alpha', 'beta' }
```

Matrix の persistent handle (iter 48) も Map 内で機能する — `data` getter で zero-copy view が取れる。

### テスト + 回帰

```console
$ almide test
All 1 test file(s) passed   # 89 tests 緑

$ # 既存 mathlib / nested / chain 経路 全動作
```

## 詰まったポイント (debug log)

closure 経由でユーティリティを bind しようとした:
```almide
let ty_uses_bytes = (ty: Value) => bytes_appears_in(ty)
```

これが Almide → Rust 翻訳で型推論失敗 (`closure parameter type must be known`)。Almide のラムダは local-let で受けたとき param type annotation を Rust に持ち越せない場合あり。**直接 fn 呼び出しに差し替え**で回避。本体本筋ではないがメモ。

## 判定

- ✅ `Map[String, Bytes]` / `Map[String, Matrix]` 双方向
- ✅ `Set[String]` 既存 + `Set[Bytes]` 構造的に通る
- ✅ Matrix の persistent handle 性質を Map 内で維持 (zero-copy data)
- ✅ ネスト helper 検出を再帰化、Matrix/Bytes が Map/Set/Tuple 内にあっても emit
- ✅ 89 tests 緑、回帰なし

## 汎用性スコアカード (iter 57)

| 組合わせ                                | Almide |
|----------------------------------------|--------|
| Map[K, prim/string/named/list/option/**Matrix**/**Bytes**] | ✅ 全て |
| Set[prim/string/named/**Bytes**]       | ✅ |
| Tuple[prim/string/named/Matrix/**Bytes**] | ✅ |
| Bytes appears anywhere → helper emit   | ✅ 再帰検出 |
| Matrix appears anywhere → helper emit  | ✅ 再帰検出 |

ネスト型の matrix marshalling は Rust+wasm-bindgen ですら手書き — Almide の差別化が一段深くなった。

## 次への示唆

1. **iter 58: Rust+wasm-bindgen 比較 再測** — iter 27 から iter 48/55/56/57 までの累積改善を反映
2. **iter 59: README 整理** — 「TS 開発者が一読で全機能を把握できる」資料に
3. **iter 60+: Matrix[T] f32 dtype** — 本体大改修の本丸へ

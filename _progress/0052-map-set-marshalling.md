# 0052 — Map[K,V] / Set[T] marshalling: 型汎用をさらに拡張

**日付**: 2026-04-14
**項目**: Tuple に続き Map / Set も自動 marshalling。「Rust+wasm-bindgen が手書きを要求する型を Almide は自動化」シリーズ第 5-6 種

## なぜ

ハッシュマップ・集合は TS で頻出。Rust+wasm-bindgen では `#[wasm_bindgen]` 経由で手書きマーシャリングが必要、AssemblyScript では存在しない。Almide は **型宣言だけで TS `Map<K,V>` / `Set<T>` と双方向**。

## 実装 (wasm-bindgen のみ、Almide 本体無変更)

Almide の WASM ABI (`emit_wasm/calls_map.rs`, `calls_set.rs`):
- Map: `[len:i32][k0][v0][k1][v1]...` — packed KV pairs
- Set: `[len:i32][e0][e1]...` — List 同形、要素一意

JS 側で同じ layout を生成・読み取る helper を per-signature で emit。

### 型サポート (iter 52 スコープ)
- **Map** key/value: Int / Float / Bool / String
- **Set** element: Int / Float / Bool / String
- ネストした Map/Set (`List[Map[...]]` 等) は次 iter

### シグネチャ (signature-based dedup)
- `_writeMap_<K><V>` / `_readMap_<K><V>` (例: `_writeMap_SI` = String→Int)
- `_writeSet_<E>` / `_readSet_<E>`

### 生成例

```js
function _writeMap_SI(m) {
  const entries = (m instanceof Map) ? Array.from(m.entries()) : Array.from(m);
  const n = entries.length;
  const pair = 12;  // key_ptr(4) + value_i64(8)
  const ptr = _exports.__alloc(4 + n * pair);
  const view = new DataView(_exports.memory.buffer);
  view.setInt32(ptr, n, true);
  for (let i = 0; i < n; i++) {
    const [key, val] = entries[i];
    const base = ptr + 4 + i * pair;
    view.setInt32(base, _writeString(key), true);
    view.setBigInt64(base + 4, BigInt(val), true);
  }
  return ptr;
}

function _readMap_SI(ptr) {
  const view = new DataView(_exports.memory.buffer);
  const n = view.getInt32(ptr, true);
  const out = new Map();
  for (let i = 0; i < n; i++) {
    const base = ptr + 4 + i * 12;
    out.set(_readString(view.getInt32(base, true)),
            Number(view.getBigInt64(base + 4, true)));
  }
  return out;
}
```

### TS 型
```ts
m: Map<string, number>   // Map[String, Int]
s: Set<number>           // Set[Int]
```

## 検証

### 入力 (Almide)
```almide
pub fn make_str_int() -> Map[String, Int] =
  map.set(map.set(map.set(map.new(), "a", 1), "b", 2), "c", 3)

pub fn get_or_zero(m: Map[String, Int], k: String) -> Int = map.get(m, k) ?? 0

pub fn make_set() -> Set[Int] =
  set.insert(set.insert(set.insert(set.new(), 1), 2), 3)

pub fn has(s: Set[Int], x: Int) -> Bool = set.contains(s, x)
```

### 実行 (Node)
```console
make_str_int: Map(3) { 'a' => 1, 'b' => 2, 'c' => 3 }  instanceof Map: true
  get_or_zero(a): 1
  get_or_zero(z): 0
make_int_str: Map(2) { 1 => 'one', 2 => 'two' }
  get_or_unknown(1): one
  get_or_unknown(9): unknown
make_set: Set(3) { 1, 2, 3 }  instanceof Set: true
  has(2): true
  has(99): false

user.get(x): 100   # JS で new Map(...) を渡しても動く
user.has(20): true # JS で new Set(...) を渡しても動く
```

### テスト
```console
$ almide test
All 1 test file(s) passed  # 86 tests (既存 83 + Map/Set 3 本)
```

## 判定

- ✅ Map[String, Int] / Map[Int, String] / Map[Int, Float] 双方向 marshalling
- ✅ Set[Int] / Set[String] / Set[Float] / Set[Bool] 双方向
- ✅ JS 側 `new Map([...])` / `new Set([...])` がそのまま param に渡せる
- ✅ TS `.d.ts` に `Map<K, V>` / `Set<T>` 型を自動出力
- ✅ unique signature ごとに 1 helper emit (dedup)
- ✅ Almide 本体無変更、86 tests 緑、非 Map/Set モジュール回帰なし

## 副産物 (Almide 本体の別バグ発見)

ユーザ Almide コードで `var m = map.new(); m = map.insert(m, k, v)` と書くと WASM コンパイルが

```
CompileError: function #103 failed: not enough arguments on the stack for local.set
```

で落ちる。`emit_map_call` の "insert" 実装が返り値を pop したあと stack に残さず、外側の assign が参照できない。**canonical API の `map.set(m, k, v)` を使えば回避できる**ので本件は iter 52 のブロッカーではないが、本体の stdlib emit バグとして記録。別 iter で修正。

## 汎用性スコアカード (iter 52 時点)

| 型            | wasm-bindgen | AssemblyScript | **Almide** |
|---------------|--------------|----------------|------------|
| String        | ✅ 手書き       | ✅              | ✅ 自動 |
| List[T]       | 🟡 部分         | 🟡              | ✅ |
| Option[T]     | ❌            | ❌              | ✅ |
| Result[T, E]  | ❌            | ❌              | ✅ |
| Record        | 🟡 手書き       | ❌              | ✅ 自動 |
| Variant       | ❌            | ❌              | ✅ |
| Matrix        | ❌            | ❌              | ✅ 持続 handle |
| Tuple         | 🟡 手書き       | ❌              | ✅ 自動 |
| **Map[K,V]**  | 🟡 手書き       | ❌              | ✅ **today** |
| **Set[T]**    | 🟡 手書き       | ❌              | ✅ **today** |
| Bytes / Uint8Array | 🟡         | 🟡              | 🟡 next |

Almide は「型自動化」9 種 (`String/List/Option/Result/Record/Variant/Matrix/Tuple/Map/Set`)。wasm-bindgen に対して **質的差別化の幅が顕著に拡大**。

## 次への示唆

1. **iter 53: Bytes / Uint8Array** — バイナリ IO の最低ライン (画像処理・WASM ならほぼ必須)
2. **iter 54: map.insert バグ修正** — Almide 本体 emit の insert 経路、`set` 同等で返値保持
3. **iter 55+: tree-fuse** — perf 軸に戻る、compose fn の 1.3× loss 解消

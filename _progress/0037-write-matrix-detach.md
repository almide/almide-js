# 0037 — `_writeMatrix` の grow-detach 安全化 + bench OOM 回避

**日付**: 2026-04-14
**項目**: P2-1 Matrix の robustness — 大行列 chain で crash しないように

## 動機 (iter 36 で発覚した bug)

`fma` ベンチで 512×512 ループ実行中 `_writeMatrix` が
`RangeError: Offset is outside the bounds of the DataView` で crash。

### 原因 1 (修正): 入力 view の grow-detach
ユーザーが `prevResult.data`(zero-copy view over WASM memory) を再投入する
ケースで:
1. `_writeMatrix(m)` は `__alloc(8 + n*8)` を呼ぶ
2. これが WASM memory.grow を引き起こす
3. 直前まで参照していた `m.data` (旧 ArrayBuffer view) が **detached**
4. 後の `out.set(m.data)` で fail

### 原因 2 (回避): `__alloc` は bump-only で free しない
Bench を 31 iters × (各 ~10MB alloc) で繰り返すと数百MB蓄積。
別問題 (Almide compiler 側) なので bench 側で iters を控えめに。

## 修正

### `_writeMatrix` を grow-safe に

**Before**:
```js
function _writeMatrix(m) {
  const ptr = _exports.__alloc(8 + n * 8);   // ← may detach m.data
  const buf = _exports.memory.buffer;
  const view = new DataView(buf);
  view.setInt32(ptr, rows, true);
  ...
  if (data instanceof Float64Array) out.set(data);   // ← FAIL if data was view-into-WASM
}
```

**After**:
```js
function _writeMatrix(m) {
  const data = m.data;
  // Detach BEFORE alloc. .slice() copies into a fresh standalone TypedArray
  // — survives any subsequent WASM memory grow.
  const src = (data instanceof Float64Array)
    ? data.slice()
    : Float64Array.from(data);
  const ptr = _exports.__alloc(8 + n * 8);
  const buf = _exports.memory.buffer;
  const view = new DataView(buf);
  view.setInt32(ptr, rows, true);
  view.setInt32(ptr + 4, cols, true);
  new Float64Array(buf, ptr + 8, n).set(src);
  return ptr;
}
```

### bench iter 控えめ化

`chain_bench.mjs`: `n >= 256` の時 `iters = 20` でクランプ (memory pressure 緩和)。

## 証拠

```console
$ almide test
test result: ok. 81 passed
```

(test を `data.slice()` / `.set(src)` 期待に更新)

## 制約

`__alloc` の bump-only behavior は **Almide compiler 側のタスク**:
- option A: free 関数を export して JS 側で per-call cleanup
- option B: scope-based arena (関数呼び出し開始時にチェックポイント、終了時に巻き戻し)
- option C: GC (大物)

短期: bench / docs 側で iters を控えめに、ユーザーには `.slice()` で結果を保持してから次の操作に使うことを推奨。

## 判定

- ✅ ユーザーが既存 result を chain に渡しても detach で crash しない
- ✅ bench は 256 まで安定動作
- 🟡 大行列 (512+) の長時間 loop は `__alloc` 改善後

## 次への示唆

1. **WASM `__free(ptr, size)` を Almide 本体に追加** — JS 側で明示解放
2. **WASM memory ceiling の警告メッセージ** — JS 側で `memory.buffer.byteLength`
   を見て 1GB 超で console.warn
3. **完全な fusion pass 実装** (Almide 本体) — chain そのものを 1 op に削減
   して allocs を減らす

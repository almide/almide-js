# 0039 — `__heap_save` / `__heap_restore` を Almide WASM 本体に追加

**日付**: 2026-04-14
**項目**: bump allocator の OOM を緩和する arena cleanup primitive

## 動機

iter 37 で発覚: Almide の WASM `__alloc` は bump-only (free しない)。長時間
ループで heap が膨張、512×512 matmul を 31 iter で WASM memory.grow 失敗 → crash。

JS 側で寿命短い計算結果を毎回まるごと忘れたいケースが多い (chain ops, inner
loops)。Rust の arena allocator や C++ の `std::pmr` 相当のスコープ管理を
WASM 関数として export できれば、追加コスト 0 で OOM が消える。

## 実装

### 1. `runtime::register_runtime_functions` に 2 fn 追加

```rust
let heap_save_ty = emitter.register_type(vec![], vec![ValType::I32]);
emitter.rt.heap_save = emitter.register_func("__heap_save", heap_save_ty);

let heap_restore_ty = emitter.register_type(vec![ValType::I32], vec![]);
emitter.rt.heap_restore = emitter.register_func("__heap_restore", heap_restore_ty);
```

### 2. `RuntimeFuncs` struct に index フィールド + initializer

`heap_save: 0, heap_restore: 0,` を `WasmEmitter::new` 内に追加。

### 3. `compile_runtime` に body 追加

```rust
fn compile_heap_save(emitter: &mut WasmEmitter) {
    let mut f = Function::new([]);
    f.instruction(&Instruction::GlobalGet(emitter.heap_ptr_global));
    f.instruction(&Instruction::End);
    emitter.add_compiled(CompiledFunc { type_idx, func: f });
}

fn compile_heap_restore(emitter: &mut WasmEmitter) {
    let mut f = Function::new([]);
    f.instruction(&Instruction::LocalGet(0));
    f.instruction(&Instruction::GlobalSet(emitter.heap_ptr_global));
    f.instruction(&Instruction::End);
    emitter.add_compiled(CompiledFunc { type_idx, func: f });
}
```

### 4. `mod.rs` の export 追加

```rust
exports.export("__heap_save", ExportKind::Func, idx);
exports.export("__heap_restore", ExportKind::Func, idx);
```

### 5. **重要修正**: DCE entry_points に追加

DCE pass (`emit_wasm/dce.rs::eliminate_dead_code`) が「caller がいない関数は
unreachable stub に置換」する。`__heap_save`/`__heap_restore` は wasm 内に
caller がない (JS 専用 export) ため stub 化されてしまい、`global_get` の
代わりに `unreachable; end` だけが emit されていた。

```rust
// __heap_save / __heap_restore are JS-callable arena-cleanup helpers;
// they have no callers inside the wasm but the JS side relies on them.
entry_points.insert(emitter.rt.heap_save);
entry_points.insert(emitter.rt.heap_restore);
```

これを 2 行追加して保持確認。これがハマりどころで debug println で
「compile_heap_save は呼ばれている」「rt.heap_save=18 で正しい」「compiled[1]
に push されている」と確認しても binary には `unreachable; end` のみ。
DCE が後段で書き換えていた。

## 検証

```console
$ almide test
All 201 test file(s) passed   # Almide 本体

$ wasm-tools dump /tmp/test_heap3.wasm | grep -A4 "func 18\|func 19"
============== func 18 ====================
 0x44e | 04   | size of function
 0x44f | 00   | 0 local blocks
 0x450 | 23 00 | global_get global_index:0    ← 正しく heap_ptr_global を読む
 0x452 | 0b   | end
============== func 19 ====================
 0x453 | 06   | size of function
 0x454 | 00   | 0 local blocks
 0x455 | 20 00 | local_get local_index:0
 0x457 | 24 00 | global_set global_index:0    ← heap_ptr_global を書き戻す
 0x459 | 0b   | end
```

### Bench

```js
import init, { legacy, __heapSave, __heapRestore } from './fma_wasm.js';
await init();

const ck = __heapSave();   // returns 644 (current heap_ptr)
for (let i = 0; i < 200; i++) {
  const r = legacy(a, b, 1.5, -0.5);  // alloc 8MB internally
  void (r.data[0]);                    // touch result
  __heapRestore(ck);                   // free everything since checkpoint
}
// 200 iters @ 512×512 OK — was OOM at ~30 before
```

## wasm-bindgen 側の対応

`almide-wasm-bindgen/src/mod.almd` の `generate_esm` preamble に
`export function __heapSave()` / `__heapRestore(ck)` を追加。`.d.ts` にも
JSDoc 付き宣言を出す。

## 判定

- ✅ Almide WASM 本体に scope-level cleanup primitive 追加
- ✅ DCE の罠を文書化 (新しい JS-only export を追加する人が同じハマりをしないように)
- ✅ JS 側から `__heapSave`/`__heapRestore` で OOM 完全回避可能
- ✅ Almide 全 201 test pass

## 制約と次への示唆

- **rewind 後の view は invalid**: Matrix 戻り値の `data` (Float64Array view)
  は `__heapRestore` で消える。`.slice()` で copy しない限り使えない
- **Auto-scope は別問題**: JS wrapper が個々の関数呼び出しで auto save/restore
  する仕組みは未実装 (return が pointer の場合 view detach 問題)
- **本当の GC / free**: 個別 alloc を free する仕組みは入れていない (single
  checkpoint で十分多くのケースに対応)

次の自然な前進:
1. Auto save/restore for non-pointer returns (Int/Float/Bool returning fns)
2. fusion pass (Almide 本体、scale+scale+add → fma 自動書換え)
3. wasm-opt + SIMD128 enable

# 0038 — Almide 本体 2件修正 (lower conflict + matrix runtime injection bug)

**日付**: 2026-04-14
**項目**: Almide 本体に直接コミット — develop が壊れていた 2 件を修正

## 修正 1: `lower/mod.rs` の conflict marker 削除

私の earlier `git stash pop` (iter 16 で codegen bug 検証時) が残した
`<<<<<<< / ======= / >>>>>>>` マーカー 3 行を削除。develop の現状版
(`lower_program_with_prefix(prog, env, type_map, Some(name))` 1 行) を採用。

`||||||| Stash base` と `>>>>>>> Stashed changes` 側は古いプロトタイプ
(`lower_program_with_prefix_and_aliases` という存在しない関数を参照) なので
不採用。

これだけで develop の build が緑に戻る。

## 修正 2: `replace_matrix_runtime` の早期 exit バグ

### 症状

matrix を使う Almide コードが **Rust target で 106 errors** 出して compile 失敗:

```
error[E0428]: the name `almide_rt_matrix_map` is defined multiple times
   --> src/main.rs:408:1   ← burn 版
   --> src/main.rs:1018:1  ← Vec 版
```

burn-backed と Vec-backed の両方の matrix runtime が main.rs に出力されていた。

### 原因

`src/cli/mod.rs::replace_matrix_runtime` は `pub type AlmideMatrix = Vec<Vec<f64>>`
を見つけたら burn を inject、後続の Vec 版 matrix 関数を skip する設計。

skip ルール (旧):
```rust
if line.starts_with("pub fn almide_rt_matrix_")
    || line.starts_with("    ")
    || line.starts_with("        ")
    || line.starts_with("// matrix")
    || line == "}" || line.is_empty() {
    continue;
}
in_matrix_block = false;
```

私が iter 36 で追加した `almide_rt_matrix_fma` には `///` doc comment を
3 行付けていた。`///` lines はどの skip パターンにも match せず、最初の `///`
で `in_matrix_block = false` → 後続の `pub fn almide_rt_matrix_*` が skip されず
出力 → burn 版と二重定義 → compile error。

### 修正

`src/cli/mod.rs::replace_matrix_runtime` のロジックを「何が skip 対象か列挙」
から「**何が end-of-block か明示**」に反転:

```rust
if in_matrix_block {
    let trimmed = line.trim_start();
    if trimmed.starts_with("pub fn ") && !trimmed.starts_with("pub fn almide_rt_matrix_") {
        in_matrix_block = false;
        // Fall through to emit this non-matrix line.
    } else {
        continue;
    }
}
```

block の終了条件は **`almide_rt_matrix_*` 以外の `pub fn`** だけ。それ以外
(doc comment / blank / indented body / section divider / inline helper) は
全て skip される。doc comment が増えても誤動作しない。

### burn 側にも `almide_rt_matrix_fma` 追加

burn matrix runtime (`runtime/rs/burn/matrix_burn.rs`) は Vec 版を完全置換
するので、`fma` も同等実装が必要:

```rust
pub fn almide_rt_matrix_fma(a: &AlmideMatrix, ka: f64, b: &AlmideMatrix, kb: f64) -> AlmideMatrix {
    match (a, b) {
        (AlmideMatrix::Small { ... }, AlmideMatrix::Small { ... }) => {
            // unsafe-pointer 1 pass loop, 4-wide unrolling...
        }
        (AlmideMatrix::SmallF32 { ... }, AlmideMatrix::SmallF32 { ... }) => { ... }
        _ => almide_rt_matrix_add(
            &almide_rt_matrix_scale(a, ka),
            &almide_rt_matrix_scale(b, kb),
        ),
    }
}
```

burn-backed (大行列) は scale+add fallback、Small (≤2048×2048) は unsafe-loop で
1 pass。

## 検証

```console
$ make install
$ almide test
All 201 test file(s) passed

$ almide run /tmp/fma_test.almd
12.0      # matrix.fma(a, 2.0, b, 1.0) at (0,0): 1*2 + 10 = 12
48.0      # at (1,1): 4*2 + 40 = 48

$ cd almide-wasm-bindgen && almide test
All 1 test file(s) passed   # 81 tests
```

Almide 本体 (201 file) + wasm-bindgen (81 tests) 全緑。

## 判定

- ✅ Almide 全テスト復旧 (matrix を使うコードが Rust target で動く)
- ✅ `matrix.fma` が Rust target でも動作
- ✅ replace_matrix_runtime 関数が doc comment / 任意の非 pub-fn 行に頑健
- ✅ 将来 matrix.rs に何を追加しても injection が壊れない

## 次への示唆

- ndarray を使った Rust matmul との真の比較ベンチ (Rust target で matrix が動くようになったので可能に)
- `__free` か arena alloc を Almide に追加して bench OOM 解消
- `///` を含む runtime fn を CI で検知する test

# 0054 — Almide 本体: Unit RHS への assign で WASM 検証失敗を修正

**日付**: 2026-04-14
**項目**: iter 52 で発見した Almide 本体 WASM emit バグの修正

## 背景

iter 52 で Map marshalling を検証中に発覚:

```almide
var m = map.new()
m = map.insert(m, "a", 1)   // map.insert は Unit 返り (stdlib 定義)
```

`map.insert` は stdlib で `return = "Unit"` で、WASM emit は **in-place mutation + stack に値を残さない** (Unit らしい振る舞い)。
しかし **外側の `m = ...` が `local.set(m_local)` を emit** し、スタックから値を pop しようとするが、**何も積まれていない** → WASM 検証失敗:

```
CompileError: function #103 failed: not enough arguments on the stack for local.set
```

Almide 本体 (`spec/stdlib/map_mutable_test.almd`) では `map.insert(m, k, v)` を **文**として使うので Rust パスは通る。しかし:

1. ユーザが「式」として misuse → WASM 検証クラッシュ (悪い UX)
2. 根本原因は type checker が「Unit を Map に代入」を type error として検出できていない
3. 同様の `map.delete`, `set.delete`, `map.clear`, `set.clear`, `bytes.*_append` 等もすべて同じ問題を抱える可能性

## スコープ判定

完全な根治は type checker の constraint 修正 (Stmt::Assign で RHS.ty = LHS.ty を要求) だが、既存コード全体への影響が大きい(別の型不整合を顕在化してしまう)。**iter 54 では防御的 emit 修正** に絞り、type checker 改修は別 iter で扱う。

## 修正

`crates/almide-codegen/src/emit_wasm/statements.rs` の `IrStmtKind::Assign`:

```rust
if values::ty_to_valtype(&value.ty).is_none() {
    // Unit / Never RHS: run for side-effects, don't local_set.
    self.emit_expr(value);
} else if is_cell {
    // ... 既存の cell パス
} else {
    self.emit_expr(value);
    wasm!(self.func, { local_set(local_idx); });
}
```

- Unit/Never が RHS なら `emit_expr` だけ呼ぶ (副作用を走らせる)
- `local_set` は省く → 検証クラッシュ回避
- `m` の値は `map.insert` の in-place writeback でもう更新済み (stdlib emit がやっている)

## 検証

### 新テスト (クラッシュしていたパターン)

```almide
pub fn make_via_insert() -> Map[String, Int] = {
  var m = map.new()
  m = map.insert(m, "a", 1)   // 以前は compile error
  m = map.insert(m, "b", 2)
  m
}

pub fn make_via_stmt() -> Map[String, Int] = {
  var m = map.new()
  map.insert(m, "x", 10)      // canonical 文形式
  map.insert(m, "y", 20)
  map.insert(m, "z", 30)
  m
}
```

### 実行

```console
$ node -e 'import("./map_insert_test.js").then(async m => {
    await m.default();
    console.log("make_via_insert:", m.make_via_insert());
    console.log("make_via_stmt:",   m.make_via_stmt());
  })'
make_via_insert: Map(2) { 'a' => 1, 'b' => 2 }     # 以前は WASM 検証失敗
make_via_stmt:   Map(3) { 'x' => 10, 'y' => 20, 'z' => 30 }
```

### 回帰

```console
$ almide test               # 本体全スペック
All 201 test file(s) passed

$ cd almide-wasm-bindgen && almide test
All 1 test file(s) passed   # 88 tests
```

## 判定

- ✅ `m = <unit-returning-call>` が WASM 検証クラッシュしない
- ✅ canonical な statement 形式 `map.insert(m, k, v)` も継続動作
- ✅ 既存 201 spec + wasm-bindgen 88 tests 全緑
- ✅ 副作用 (in-place mutation) はそのまま保持

## 既知の制約 (別 iter で扱う)

- **type checker は Unit → T の assign を今も見逃す** (`var m: Int = 1; m = "hello"` も通る)。これは constraint 生成の別バグ、影響範囲大のため別 iter で慎重に扱う
- 本 patch は「防御的」。正しい姿は checker で type error として報告し、emit まで到達させないこと

## 次への示唆

1. **iter 55: tree-fuse / n-ary fma** — perf 軸に戻り、compose fn の 1.3× loss を倒す
2. **別 track: type checker の assign constraint** — Unit→T rejection を追加 (別ブランチで慎重に)
3. **iter 56+: 型汎用の仕上げ** — nested 組み合わせ (`List[Map[...]]` 等)

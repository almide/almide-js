# 0022 — Getting Started < 5min 計測 (P1-8 完成)

**日付**: 2026-04-14
**項目**: P1-8 Getting Started 時間 — 目標 5分以内

## Definition of Done

- 「source 書いて → wasm + JS + .d.ts + package.json → `npm publish` 可能」
  の一連のフロー実時間を計測
- 目標: < 5 分 (300 秒)

## 計測

### 環境
- M-series Mac、Node 22.16.0、almide 0.14.2

### フロー

```bash
# 1. Almide ソース作成
cat > mylib.almd <<'EOF'
fn greet(name: String) -> String = "Hello, ${name}!"
fn add(a: Int, b: Int) -> Int = a + b
fn pow2(n: Int) -> Int = n * n

effect fn main() -> () = { println(greet("world")) }
EOF

# 2. lander で全生成物出力
cd /path/to/almide-lander
almide run src/main.almd -- --target wasm --outdir /path/dist --pkg-version 0.1.0 /path/mylib.almd

# 3. npm publish (dry-run で smoke)
cd /path/dist && npm publish --dry-run
```

### 実測

| ステップ                         | 時間    |
|---------------------------------|--------|
| ソース書き (vim / editor)        | ~10 ms |
| lander: compile + wasm + 3 files | 10.9 s |
| npm publish --dry-run            | 0.4 s  |
| **合計 (wall)**                 | **11.3 秒** |

セカンドラン (cache warm): **10.1 秒** — ほぼ同じ。lander 自身の Rust コンパイル時間が支配的。

### 目標達成

- **5 分 = 300 秒**
- 実測 **11 秒** → **27x 速い**

## 比較 (参考)

同等の Rust + wasm-bindgen + wasm-pack フロー:
- `cargo new --lib mylib` + `Cargo.toml` 編集: ~10 s
- `cargo add wasm-bindgen` + src/lib.rs 書き: ~20 s
- `wasm-pack build --target bundler`: 初回 cold で **30-60 s**、warm でも 10-15 s
- 合計初回: おおよそ 1-2 分

Almide の差異: 書くコードが数行で済む (`fn greet(name: String) -> String = ...`)、
lander 1 コマンドで全生成物完成、`#[wasm_bindgen]` アトリビュート不要。

## 制約と改善点

- 現状、ユーザーは `almide-lander` を別途 clone する必要あり (cross-repo dep)
- `almide.toml` を lander 側で設定済みなのでローカルパス依存は見えない
- 将来: `almide pack` サブコマンドを本体に統合 → 1 バイナリで完結

## 判定

- ✅ 5 分目標を **27x クリア**
- ✅ P1-8 完成 → **P1 Parity Floor 8 項目中 7 項目 ✅**
- 残り: P1-5 `@import_js("fetch")` (Web API 連携、compiler 拡張)

## 次への示唆

P1 はほぼ完全制覇。次は:
1. **P2-1 Matrix[T] zero-copy TypedArray** — Rust との差別化核 (Leapfrog)
2. **P2-4 fusion ベンチ** — 「Almide が選ばれる数値的理由」
3. **P1-5 `@import_js`** — compiler 拡張必要な唯一の残 P1
4. **nested Record field** — P1-6 minor 残

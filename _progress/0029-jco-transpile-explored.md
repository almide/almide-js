# 0029 — jco transpile 実験 (P3-3 探索、Component Model 化のギャップ顕在化)

**日付**: 2026-04-14
**項目**: P3-3 jco transpile を Almide 出力に試して、Component Model 化に必要な変更を洗い出す

## 試した手順

1. `almide-lander --target wasm` で hello.wasm + hello.wit 出力
2. `wasm-tools component embed` で WIT を wasm に埋め込み
3. `wasm-tools component new --adapt wasi_snapshot_preview1=...` で WASI Preview 1→2 アダプタ付きで Component Model wasm を作成
4. `jco transpile` で JS バインディング生成 — の予定だったがその前で止まる

## 発見 (3 件のギャップ)

### Gap 1: WIT 型名は spec 最新版に揃える必要

旧名 `float64` は wasm-tools が拒否。`f64` に修正済 (本 iter で適用)。

### Gap 2: 文字列の canonical ABI 不一致

WIT の `string` パラメータは canonical ABI で **`(ptr, len)` の 2 引数 i32**。
Almide の string ABI は `i32 ptr to [len:i32][data:u8...]` (ポインタ 1 個)。

```
expected: [I32, I32] -> [I32]   (canonical ABI for string param + string return)
found:    [I32]      -> [I32]   (Almide's length-prefixed pointer)
```

このまま `wasm-tools component new` を通すと `type mismatch for function 'greet'`。

**解決パス**:
- (A) Almide compiler に `--target component` を追加し、canonical ABI で string を emit
- (B) WIT 側で string を使わず `list<u8>` で扱う (ergonomic 損失)

### Gap 3: 識別子の kebab-case と wasm export 名の不整合

WIT identifier は kebab-case (`is-even`) を要求するが、Almide は wasm を `is_even` で
export。Component Model のデフォルトマッピングは厳密一致なのでミスマッチ。

```
WIT:  export is-even: func(n: s64) -> bool;
wasm: (export "is_even" ...)
```

**解決パス**:
- (A) Almide compiler が wasm export 名を kebab-case で出す
- (B) wasm-bindgen 側で WIT の関数名を Almide の元の名前 (snake_case) のまま出す
  — ただし WIT spec を緩める必要があり、現実的には (A) が筋

### 整数のみのモジュールでも Gap 3 でブロック

文字列を全く使わない `int → int` のみのモジュールでも `is_even` の hyphen 化問題
で詰まる。すべて 1 単語 (`add`, `pow2`) なら通る可能性高い (未確認)。

## 修正済みの WIT 改善

1. `float64` → `f64` (現行 spec)
2. interface ラッパを廃止して world 直接 export — wasm の plain export 名にマッチ
   させる狙い (が Gap 3 で阻止)

## 判定

- 🟡 P3-3 は **環境セットアップは通る** (jco / wasm-tools 入手、WIT は構文 valid)
- ❌ Component Model wasm 化は **Almide compiler に追加実装が必要** (Gap 2 + Gap 3)
- ✅ ギャップを 3 件、明確に要件として文書化

## 必要な次ステップ (Almide 本体側)

1. `almide build --target component` — wasm-bindgen の代わりに Component Model 出力
2. canonical ABI で string / list / record をエンコード
3. wasm export 名を WIT identifier (kebab-case) に揃える
4. wasi_snapshot_preview1 を preview2 mapping で emit

## 次への示唆 (wasm-bindgen 側)

- P3 系は当面これで頭打ち。Almide 本体の component 対応待ち
- 残せる小物: **WIT 自体は valid な状態** で維持しておけば、Almide 本体が対応した
  瞬間に jco pipeline が通る
- Vision 戦略: P3 は depend 待ち、P1-5 (`@import_js`) も同じ depend 構造
- 当面の進歩は **Almide 本体に貢献する** か、**P2 残件 (closure / ndarray ベンチ)** に集中

## 推奨

P3 系の進捗が compiler 待ちなので、次は:
1. **Almide 本体に `matrix.fma` を提案実装** (fusion 緩和、ベンチ改善)
2. **closure 橋渡し** — P1-6 残件、wasm 側 closure repr 確認
3. **ndarray 比較ベンチ** — Rust 比較を厳しくする
4. **VS Code 拡張のホバーで .d.ts を表示するデモ** — UX 改善

または `/loop` は一旦区切り、ユーザー指示を仰ぐタイミングかもしれない。

# 0059 — 公開資料を現状反映 + loop 停止

**日付**: 2026-04-15
**項目**: iter 58 までの成果を README / vision に反映、loop の受け渡しを仕上げる

## なぜ

iter 58 で「Rust+wasm-bindgen 超え」の受けが取れた (size 7.53× / matmul 1.45-1.84× 勝 / chain 拮抗)。これ以上の perf 攻撃は Matrix[T] f32 dtype (**本体大改修、10-20 iter 不安定化リスク**) になるため、**安定重視** で receipts iter にして仕上げる方針。

## 反映した資料

### 1. `almide-wasm-bindgen/README.md`

- 型表に **Tuple / Bytes / Map / Set** 行を追加
- Status 表: iter 51-58 の着地を各項目にリンク
- Performance セクションを iter 58 の fresh 数値に全面書き換え、pure-JS 比を Rust+wasm-bindgen 比較中心に
- multi-host 実動 (6/7 runtime) を明記

### 2. `almide-js/README.md`

- 旧 "experimental scaffold" 文言を撤廃し、**進捗ログ/ベンチリポジトリ** として再定義
- 現状サマリ (P1 8/8、P2 5/7、P3-2 ✅) + working example + bench 表
- サポート型 13 種表 (プリミティブ + 複合)
- multi-host 状況
- 関連リポ (almide / almide-wasm-bindgen / almide-bindgen / almide-lander) リンク

### 3. `almide-lander/README.md`

- Usage に `--target wasm` + `--publish` / `--pkg-version` 群を追加
- "How it works" に WASM pipeline を追記
- Architecture 図に almide-wasm-bindgen を追加

### 4. `JS_TS_FRIENDLY_VISION.md`

- **P1-1** → ✅ (13 種型 + ネスト合成 対応で完全クリア)
- **P2-1** → 文面を persistent handle 中心に更新
- **P2-4** → ✅ (Rust 比較で拮抗到達、pure-JS 比は構造的に改善余地あり)
- **P2-6** → 数値を 3.7× → 7.53× に更新

### 5. `almide-lander` コミット整理

未コミットだった `--target wasm` パイプライン、wasm-opt 統合、README 更新を 2 コミットにまとめて push 可能な状態に。

## 最終スコアカード

| 軸 | 状態 |
|----|------|
| P1 Parity floor | **8 / 8 ✅** |
| P2 Leapfrog | **5 / 7 ✅** (残 P2-2 dtype, P2-3 shape-spec, P2-5 effect 可視化) |
| P3 Frontier | **P3-2 ✅** (WIT)、P3-1/P3-3 は Almide 本体の Component Model 拡張待ち |
| 型自動化 | **13 種** (プリミティブ + List / Option / Result / Record / Variant / Matrix / Tuple / Map / Set / Bytes) + ネスト合成 |
| ホスト汎用 | **6 / 7 runtime 実動** |
| perf (matmul) | **Rust+wasm-bindgen 1.45-1.84× 勝ち** |
| perf (chain axpy/compose) | **Rust 1.05-1.31× narrow** (iter 27 の 7× 負けから劇的改善) |
| size | **Rust 比 7.53× 小** |
| Almide 本体還元 | MatrixFusionPass / ConstFoldPass / SIMD f64x2 / fma / fma3 / __heap_save/restore / wasm-opt 統合 / Unit RHS assign 防御 / bulk-memory フラグ |
| テスト | almide 201 spec + wasm-bindgen 89 test 全緑維持 |

## ポジショニング (iter 58 整理)

**「TS から呼べる高性能 WASM SDK 言語」として、Rust+wasm-bindgen を超える**:

- **size 7.53×** — Workers / edge 制約で構造的優位
- **型自動化** — Record / Variant / Matrix / Tuple / Map / Set / Bytes が宣言だけで TS 側契約に。Rust は `serde-wasm-bindgen` 手書きが必須
- **計算: matmul 1.5-1.8× 勝 / chain 拮抗** — 同一水準で戦える
- **ホスト汎用**: 同 .wasm が Node / Bun / Deno / Browser / wasmtime / Python の 6 ランタイムで動作 (1 ファイル、書き換えなし)

汎用言語として Rust/Go を置換するのではなく、**「TS エコシステムの中の WASM SDK 標準」** のニッチを獲る方針が測定可能な数値として成立。

## 意図的に凍結した次手

- **Matrix[T] f32 dtype (本体大改修)**: chain を逆転までもっていく最後の構造的攻撃。10-20 iter 規模で stability を一時犠牲にする。現状拮抗のため優先度低。

## 凍結理由

いま Almide は「安定 + 測定可能な勝ち」状態にある。10-20 iter の大改修に入ると
1. 既存 201 spec の大量修正が要る
2. dtype の型推論バグで 1-2 週間不安定化しうる
3. wasm-bindgen 側の dtype 対応も同時に進める必要

→ **「拮抗 + size 圧勝 + 型自動化」のパッケージで既に Rust 超えと言える** なら、安定を優先して他の P2/P3 項目 (Component Model 実装、effect 可視化、shape-spec) か **docs / examples の充実** に回す方が全体価値が高い。

## loop 停止

iter 58 で perf 軸、iter 57 で型軸、iter 50 でホスト軸がすべて目標到達。iter 59 で受け渡し完了。**次の wakeup は不発火**。追加改善が必要な段階になったら明示指示で再開。

---

以下は **将来の再開に向けた unclaimed チェックボックス**:

- P1-6 Closure 型 (function-typed fields/args)
- P2-2 dtype 第一級 (Matrix[T] 本体大改修、上述の凍結項目)
- P2-3 shape-spec (Matrix[f32, [3,3]] → branded TS type)
- P2-5 effect の TS 可視化 (Promise<Result<T,E>> マッピング)
- P2-7 学習曲線 docs
- P3-1 --target component (Almide 本体拡張)
- P3-3 jco 連携 3 ギャップ
- P3-4 WASI preview2
- P3-5 以降 (Advanced GC / WasmGC 等)

# almide-js `_progress/`

`/Users/o6lvl4/workspace/github.com/almide/JS_TS_FRIENDLY_VISION.md` の loop で 1 項目倒すたびに、完了の証拠を 1 ファイルとしてここに残す。

## 書式

- ファイル名: `NNNN-<P?-?>-<slug>.md` (例: `0002-P1-6-string-passthrough.md`)。
- 番号は単調増加。既存の最大 + 1。
- 各ファイルに以下を含める:
  - **項目**: vision のどのチェックボックスか (P1-1 など)
  - **Definition of Done**: 実装前に言語化した完了条件
  - **証拠**: コマンド実行ログ / ベンチ数値 / `.d.ts` サンプル / diff 要約
  - **次への示唆**: 取り組み中に見えた次の一手のメモ (任意)

## 運用ルール

1. loop の各回で最優先の未完項目を 1 つだけ選ぶ (P1 → P2 → P3、同 tier 内は小さく完結するものから)。
2. 着手前に DoD をこのフォルダのドラフトに書く。
3. 実装・検証して、証拠を同ファイルに追記。
4. vision のチェックボックスを更新。
5. スナップショットが増えるほど「どこまで来たか」を外から辿れる。

## 現在のスナップショット一覧

- [0001-baseline.md](0001-baseline.md) — v0.1 時点の動作確認と緑認定範囲 (2026-04-14)
- [0002-P1-1-string-passthrough.md](0002-P1-1-string-passthrough.md) — String pass-through 実装、日本語も通過 (2026-04-14)
- [0003-almide-wasm-bindgen-split.md](0003-almide-wasm-bindgen-split.md) — WASM 系を `almide-wasm-bindgen` 新リポに分離決定 + scaffold (2026-04-14)
- [0004-wasm-bindgen-package-json.md](0004-wasm-bindgen-package-json.md) — `generate_package_json` 本実装、17テスト pass、codegen bug 1件発見 (2026-04-14)
- [0005-wasm-bindgen-generate-dts.md](0005-wasm-bindgen-generate-dts.md) — `generate_dts` 本実装、27テスト pass、generate.mjs と content 完全一致 (2026-04-14)
- [0006-wasm-bindgen-generate-esm.md](0006-wasm-bindgen-generate-esm.md) — `generate_esm` 本実装、32テスト pass、Almide 製 ESM で実 wasm が完全動作 (2026-04-14)
- [0007-pack-orchestrator-e2e.md](0007-pack-orchestrator-e2e.md) — `pack.almd` で compile→wasm→ESM+dts+pkg.json を 1 コマンド化、codegen bug 2件目発見・回避 (2026-04-14)
- [0008-lander-target-wasm.md](0008-lander-target-wasm.md) — almide-lander に `--target wasm` 追加、vision §0.5 のアーキテクチャが動くコードに (2026-04-14)
- [0009-list-int-passthrough.md](0009-list-int-passthrough.md) — List[Int] 双方向 pass-through、39テスト pass、`number[]` 型生成 (2026-04-14)
- [0010-list-float-bool-passthrough.md](0010-list-float-bool-passthrough.md) — List[Float] + List[Bool] 追加、42テスト pass、primitive list 完遂 (2026-04-14)
- [0011-list-string-passthrough.md](0011-list-string-passthrough.md) — List[String] 双方向 pass-through、45テスト pass、primitive list 全種完了 (2026-04-14)
- [0012-option-passthrough.md](0012-option-passthrough.md) — Option[T] ↔ `T | null`、null-ptr ABI 解明、51テスト pass (2026-04-14)
- [0013-result-passthrough.md](0013-result-passthrough.md) — Result[T, String] → Ok=return / Err=throw、P1-7 本丸の入り口、57テスト pass (2026-04-14)
- [0014-effect-fn-auto-wrap.md](0014-effect-fn-auto-wrap.md) — effect fn の自動 Result ラップで P1-7 完成、62テスト pass (2026-04-14)
- [0015-record-passthrough.md](0015-record-passthrough.md) — Record pass-through、WASM offsets を自前計算、67テスト pass (2026-04-14)
- [0016-almide-codegen-bugs-fixed.md](0016-almide-codegen-bugs-fixed.md) — Almide 本体 2 件のコードgen bug を根本修正、全201テスト緑 (2026-04-14)
- [0017-nested-compounds.md](0017-nested-compounds.md) — List[Option[T]]/List[Record] + stdlib type leak 修正 + TS precedence 括弧、69テスト pass (2026-04-14)
- [0018-variant-passthrough.md](0018-variant-passthrough.md) — Variant pass-through、discriminated union、72テスト pass (2026-04-14)
- [0019-npm-publish-workflow.md](0019-npm-publish-workflow.md) — lander に --publish / --pkg-version 追加、P1-4 完成 (2026-04-14)
- [0020-wasi-fd-write.md](0020-wasi-fd-write.md) — 最小 WASI fd_write、effect fn の println が console に出る (2026-04-14)
- [0021-browser-path-verified.md](0021-browser-path-verified.md) — browser fetch 経路動作検証、HTML demo 追加 (2026-04-14)
- [0022-getting-started-time.md](0022-getting-started-time.md) — Getting Started 計測、11.3秒で完結、目標 5分を 27x クリア (2026-04-14)
- [0023-matrix-zero-copy.md](0023-matrix-zero-copy.md) — Matrix を Float64Array zero-copy view に、P2-1 ✅ (2026-04-14)
- [0024-matmul-benchmark.md](0024-matmul-benchmark.md) — matmul ベンチ、Almide WASM が pure JS を 256x256 で 4.81x 上回る (2026-04-14)
- [0025-chain-fusion-bench.md](0025-chain-fusion-bench.md) — chain elementwise は fused JS に負ける (fusion pass 未実装が原因、負の結果だが valuable) (2026-04-14)
- [0026-nested-record-fields.md](0026-nested-record-fields.md) — Record の named/matrix/list/option field を recursive dispatch で対応、P1-6 完全版 (2026-04-14)
- [0027-rust-vs-almide-bench.md](0027-rust-vs-almide-bench.md) — Rust+wasm-bindgen 直接比較、matmul 2x勝/chain 7x負/size 3.7x勝 (2026-04-14)
- [0028-wit-generation.md](0028-wit-generation.md) — generate_wit + lander で .wit 出力、P3-2 ✅ (2026-04-14)
- [0029-jco-transpile-explored.md](0029-jco-transpile-explored.md) — jco transpile 試行、Component 化に必要な 3 ギャップ顕在化 (Almide 本体待ち) (2026-04-14)
- [0030-readme-and-version-bump.md](0030-readme-and-version-bump.md) — wasm-bindgen README/version を実装現状に合わせて更新 (2026-04-14)
- [0031-lander-readme-update.md](0031-lander-readme-update.md) — lander README に --target wasm 追記、architecture 図更新 (2026-04-14)
- [0032-jsdoc-generation.md](0032-jsdoc-generation.md) — .d.ts に JSDoc 自動生成、Almide signature + effect throws hint、80テスト pass (2026-04-14)
- [0033-package-json-metadata.md](0033-package-json-metadata.md) — package.json に sideEffects/engines/keywords 追加、.wit 同梱、81テスト pass (2026-04-14)
- [0034-full-demo.md](0034-full-demo.md) — examples/full_demo で全12関数・全型 ✓ 通過、canonical integration test (2026-04-14)
- [0035-tsc-strict-validation.md](0035-tsc-strict-validation.md) — 生成 .d.ts が tsc --strict 通過、Variant narrowing + 構造チェック検証 (2026-04-14)
- [0036-matrix-fma-stdlib.md](0036-matrix-fma-stdlib.md) — Almide 本体に matrix.fma 追加 (toml+Rust+WASM emit)、chain 比 1.7× 速い (2026-04-14)
- [0037-write-matrix-detach.md](0037-write-matrix-detach.md) — _writeMatrix を grow-detach safe に、bench iter 控えめ化 (2026-04-14)
- [0038-fix-almide-core-matrix-runtime.md](0038-fix-almide-core-matrix-runtime.md) — Almide 本体 2件修正 (lower conflict + replace_matrix_runtime 早期 exit)、201テスト復旧 (2026-04-14)
- [0039-heap-save-restore.md](0039-heap-save-restore.md) — Almide WASM 本体に __heap_save/__heap_restore 追加、DCE entry_points 修正、200 iter @512x512 OOM 解消 (2026-04-14)
- [0040-matrix-fusion-pass.md](0040-matrix-fusion-pass.md) — MatrixFusionPass を本体に追加、add(scale, scale) 自動で fma 書換、201テスト pass (2026-04-14)
- [0041-fusion-pass-extended.md](0041-fusion-pass-extended.md) — fusion 拡張: sub / 片側scale / neg も fma に、5パターン正解、201テスト pass (2026-04-14)
- [0042-fma-simd.md](0042-fma-simd.md) — matrix.fma の WASM emit に SIMD128 (f64x2) 追加、201テスト pass、bench は marshalling 律速 (2026-04-14)
- [0043-scale-add-sub-div-simd.md](0043-scale-add-sub-div-simd.md) — matrix.scale/add/sub/div も SIMD f64x2、4 ops + odd-tail 正常、201テスト pass (2026-04-14)
- [0044-const-fold-pass.md](0044-const-fold-pass.md) — ConstFoldPass 追加、literal 四則演算 + identity 簡約、201テスト pass (2026-04-14)
- [0045-wasm-opt-integration.md](0045-wasm-opt-integration.md) — `ALMIDE_WASM_OPT=1` で wasm-opt -O3 --enable-simd 後処理、3304→1093 bytes (-66.9%) (2026-04-14)
- [0046-lander-wasm-opt-default.md](0046-lander-wasm-opt-default.md) — lander `--target wasm` で wasm-opt デフォルト on、deploy artifact 2775→682 bytes (-75.4%) (2026-04-14)
- [0047-js-import-shim.md](0047-js-import-shim.md) — P1-5 着地: `@extern(wasm,"js",...)` → interface JSON → JS shim 自動注入、`init(url,{js:{fn:cb}})`、P1 完全クリア 8/8 (2026-04-14)
- [0048-matrix-persistent-handle.md](0048-matrix-persistent-handle.md) — Matrix class (handle) で境界越えコスト消失、chain 7×→1.3× loss (5.4× 縮小)、残りは memory bandwidth (2026-04-14)
- [0049-compose-fn-fusion-bench.md](0049-compose-fn-fusion-bench.md) — axpy (1-fma) は N>=512 で pure-JS 勝ち、compose (nested fma) は 1.3× loss で硬直、解決は tree-fuse (2026-04-14)
- [0050-multihost-smoke-test.md](0050-multihost-smoke-test.md) — 同 .wasm が Node/Bun/Deno/wasmtime/Python で同結果、6/7 ランタイム実動、汎用性軸の実証 (2026-04-14)
- [0051-tuple-marshalling.md](0051-tuple-marshalling.md) — Tuple 双方向 marshalling、TS `[T1,T2,T3]` 自動生成、83 tests pass、Rust+wasm-bindgen 要手書き型で Almide 自動化 4 種 (2026-04-14)
- [0052-map-set-marshalling.md](0052-map-set-marshalling.md) — Map[K,V] / Set[T] 双方向、TS `Map<K,V>`/`Set<T>` 自動生成、JS `new Map/Set` 直接可、Almide 自動化型 9 種に (2026-04-14)
- [0053-bytes-marshalling.md](0053-bytes-marshalling.md) — Bytes ↔ Uint8Array 双方向、バイナリ IO 下地、detach-safe copy、Almide 自動化型 10 種に (2026-04-14)
- [0054-wasm-assign-unit-rhs-fix.md](0054-wasm-assign-unit-rhs-fix.md) — Almide 本体 emit 修正: Unit RHS への assign で WASM 検証クラッシュ防止、201 spec + 88 wasm-bindgen test 緑 (2026-04-14)
- [0055-tree-fuse-fma3.md](0055-tree-fuse-fma3.md) — matrix.fma3 + tree-fuse pass、nested fma → 1-pass、compose N=512 で 1.09× (JIT tied)、chain 7×→1.1× loss で 6.4× ギャップ縮小 (2026-04-14)
- [0056-nested-type-composition.md](0056-nested-type-composition.md) — type_sig 再帰化、Map[K, List/Named/Option] と Set[Named] 対応、`Map<string,number[]>`/`Map<string,Person>` 自動 (2026-04-14)
- [0057-map-set-tuple-matrix-bytes.md](0057-map-set-tuple-matrix-bytes.md) — Map/Set/Tuple 内 Matrix/Bytes 対応 + helper 検出再帰化、`Map<string,Matrix>`/`Map<string,Uint8Array>` 動作 (2026-04-14)
- [0058-rust-comparison-rerun.md](0058-rust-comparison-rerun.md) — Rust+wasm-bindgen 再測: chain 7×→1.05-1.31× loss、size 3.7×→7.53× small、matmul 1.5-1.8× 勝継続、wasm-opt bulk-memory 修正 (2026-04-15)
- [0059-public-docs-and-wrap.md](0059-public-docs-and-wrap.md) — README / vision に iter 51-58 反映、Matrix[T] 本体大改修を凍結、P1 8/8 P2 5/7 で loop 仕上げ (2026-04-15)

# 0003 — almide-wasm-bindgen 切り出し決定

**日付**: 2026-04-14
**項目**: アーキテクチャ整合 (P1 全体の居場所調整)

## 決定

WASM+JS/TS 向け binding 生成を **`almide-wasm-bindgen` 新リポ** として分離する。`almide-bindgen` への組込はしない。

## 理由

- `almide-bindgen` は **native FFI (cdylib + byte-buffer protocol)** に最適化されている。21言語は全て「共有ライブラリをロードして C ABI で呼ぶ」モデル。
- WASM ターゲットは ABI が違う (linear memory + `__alloc`、C ABI 不使用)、消費文脈も違う (npm / browser / Deno / Bun / WASI hosts)、将来方向も違う (Component Model / WIT / jco)。
- 混ぜると `almide-bindgen` のフォーカスが薄まり、lander 側のパス分岐も汚くなる。
- Rust エコシステムでも `wasm-bindgen` は汎用 FFI とは別 crate。同じ構図を踏襲。

## 暫定選択肢の破棄

前イテレーション冒頭で書きかけた `almide-bindgen/src/bindings/javascript_wasm.almd` を revert。`mod.almd` の `supported_languages` への追加も削除済み。

## 作ったもの

```
almide-wasm-bindgen/
├── almide.toml           ← [package] name = "wasm_bindgen"
├── src/
│   └── mod.almd          ← 公開 API スタブ (version / generate_esm / generate_dts / generate_package_json)
├── README.md             ← リポの位置づけ + ABI 表 + roadmap v0.1-v0.6
└── CLAUDE.md             ← AI エージェント向けガイド
```

`src/mod.almd` には `ts_type`, `to_wasm`, `from_wasm` の基本マッパが既に入っており、次イテレーションはここに ESM/dts/package.json 本実装を足すだけで port が進む。

## lander 側の将来像 (未実装)

```bash
almide-lander --target native --lang python mylib.almd   # almide-bindgen
almide-lander --target wasm   --lang js     mylib.almd   # almide-wasm-bindgen
almide-lander --target component            mylib.almd   # (Frontier)
```

## 影響

- `JS_TS_FRIENDLY_VISION.md` §0.5 を追加 (Architecture セクション)。
- `almide-js/src/generate.mjs` は当面 reference 実装として保持。port 完了後に example/runtime に純化。
- `almide-js/README.md` のロードマップと `almide-wasm-bindgen/README.md` のロードマップが重複しているので、後で前者を後者にリンクする形に整理する (今イテレーションでは未着手、次々で良い)。

## 証拠

```console
$ ls /Users/o6lvl4/workspace/github.com/almide/almide-wasm-bindgen
CLAUDE.md  README.md  almide.toml  src

$ ls /Users/o6lvl4/workspace/github.com/almide/almide-wasm-bindgen/src
mod.almd

$ ls /Users/o6lvl4/workspace/github.com/almide/almide-bindgen/src/bindings/javascript_wasm.almd
ls: No such file or directory   # 正しく revert 済み
```

## 判定

- ✅ アーキテクチャ決定が vision に記録された
- ✅ 新リポ scaffold が立った
- ✅ 前進方向が「どの .almd ファイルに何を書くか」まで明確

## 次への示唆

次イテレーションで小さく刺すなら **`generate_package_json` の本実装** が最小・独立で、他の API に依存しない。その次に `generate_dts` (Int/Float/Bool/String/Unit まで)、最後に `generate_esm` (一番重い)。

もしくは、`almide-js/src/generate.mjs` 側で List[Int] 対応を先に進めて、後で一括 port するのも手。どちらを取るかは次のイテレーションで判断。

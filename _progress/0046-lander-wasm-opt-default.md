# 0046 — lander `--target wasm` で wasm-opt デフォルト有効化

**日付**: 2026-04-14
**項目**: iter 45 で Almide 本体に入った `wasm-opt` 統合を deploy/publish 経路で default-on にし、ユーザが何もしなくても縮んだ成果物が出るようにする

## 動機

iter 45 で `ALMIDE_WASM_OPT=1` opt-in を用意したが、ユーザが環境変数を立てない限り恩恵ゼロ。lander 経由で npm に publish する artifact は **サイズが直接エンドユーザ体験** (bundle size / network cost) なので、**deploy 経路は default-on** が妥当。逆に build の raw binary は opt-in のまま (debug 再現性優先)。

## 実装

`src/mod.almd` `run_wasm_target` に:

```almide
let skip_wasm_opt = has_flag(args, "--no-wasm-opt")
...
if not skip_wasm_opt then {
  let check = process.exec("sh", ["-c",
    "command -v wasm-opt >/dev/null 2>&1 && echo yes || echo no"])!
  if string.trim(check) == "yes" then {
    println("[2.5/4] wasm-opt -O3 --enable-simd ${wasm_path}")
    let _opt = process.exec("wasm-opt",
      ["-O3", "--enable-simd", wasm_path, "-o", wasm_path])!
  } else {
    println("[2.5/4] wasm-opt not found on PATH — skipping size optimization")
    println("        (install via: brew install binaryen | npm i -g binaryen)")
  }
}
```

### 設計ポイント

- **in-place**: 一時ファイル不要、同じ path に書き戻し
- **presence check**: `command -v wasm-opt` で事前確認 — 未インストール環境で lander を落とさない (graceful degrade + インストール手順表示)
- **SIMD 維持**: `--enable-simd` 必須 (iter 43 の f64x2 命令を scalarize させない)
- **opt-out**: `--no-wasm-opt` flag で skip (再現性重視の debug ビルド用)
- **build 本体は opt-in のまま**: lander = deploy 経路、build = 開発経路、という責務分離

## 検証

### サイズ diff

```console
$ almide run src/main.almd -- --target wasm --outdir /tmp/opt spec/mathlib.almd
[1/4] Compiling interface from spec/mathlib.almd...
[2/4] Building /tmp/opt/mathlib.wasm (--target wasm)...
[2.5/4] wasm-opt -O3 --enable-simd /tmp/opt/mathlib.wasm
[3/4] Generating ESM glue + .d.ts + .wit + package.json (v0.1.0)...
[4/4] Done.

$ almide run src/main.almd -- --target wasm --outdir /tmp/noopt --no-wasm-opt spec/mathlib.almd
(no [2.5/4] step)

$ ls -l /tmp/opt/mathlib.wasm /tmp/noopt/mathlib.wasm
 682 bytes  /tmp/opt/mathlib.wasm
2775 bytes  /tmp/noopt/mathlib.wasm
```

**4.07× 縮んだ (2775 → 682 bytes, -75.4%)**。

### 機能回帰チェック

Node で生成 ESM 経由で API 実行:

```console
$ node -e 'import("./mathlib.js").then(async m => {
    await m.default();
    console.log("area(Circle r=2):", m.area({tag:"Circle",_0:2.0}));
    console.log("area(Rect 3x4):",   m.area({tag:"Rect",_0:3.0,_1:4.0}));
    console.log("distance((0,0),(3,4)):", m.distance({x:0,y:0},{x:3,y:4}));
  })'
area(Circle r=2):       12.566370614359172
area(Rect 3x4):         12
distance((0,0),(3,4)):  5
```

- Variant (`Shape`) 双方向 marshalling 動作
- Record (`Point`) 双方向 marshalling 動作
- wasm-opt 通過後も fd layout / tag layout 保持

### テスト

```console
$ cd almide-wasm-bindgen && almide test
All 1 test file(s) passed
```

## 判定

- ✅ lander の `--target wasm` artifact が default で 4× 縮む
- ✅ `--no-wasm-opt` で opt-out 可
- ✅ wasm-opt 未インストールでも lander 落ちない (graceful)
- ✅ Variant / Record 双方向 marshalling 保持
- ✅ SIMD 命令保持 (`--enable-simd` 明示)
- ✅ wasm-bindgen test suite regression なし

## Rust+wasm-bindgen 比較更新

iter 27 時点 size 比:
- Almide: 3.7× 勝 (Rust+wasm-bindgen vs Almide 生成)

今回の default-on で deploy artifact は **更に 4× 縮む** → 実効 **~15× 勝** レベル。
Almide の size 勝ち筋が大幅に拡張。

## 次への示唆

1. **`--strip-producers` 追加**: metadata を剥がすと更に数百 bytes 節約 (safe)
2. **`wasm-opt --emit-text` で `.wat` も出力**: debug view を同梱できる
3. **Matrix[T] f32 dtype**: 次の本丸、chain bench の逆転材料
4. **Component Model**: `jco transpile` 通過に向けて本体 ABI 調整 (iter 29 のギャップ)

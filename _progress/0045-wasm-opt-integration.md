# 0045 — `wasm-opt -O3` 統合 (Almide 本体 CLI)

**日付**: 2026-04-14
**項目**: `almide build --target wasm` の出力を binaryen `wasm-opt -O3 --enable-simd` で後処理、サイズ/速度両方を底上げ

## 動機

iter 43 までで emitter 側の SIMD / fusion / const fold は一通り入った。
次に効くのは:
1. LLVM 相当の global optimizer を通すこと (我々の emitter は逐次生成で、dead store / const prop / merge 等は最低限しかやらない)
2. 生成サイズを絞ること (Rust+wasm-bindgen 比較 [0027] で勝っていた size を更に広げる)

binaryen の `wasm-opt` が業界標準なのでそこに委ねる。ただし SIMD を消さないよう `--enable-simd` 必須。

## 実装

`src/cli/build.rs` の `cmd_build_wasm_direct` を修正:

```rust
let want_opt = std::env::var("ALMIDE_WASM_OPT")
    .map(|v| v == "1" || v == "true").unwrap_or(false);
if want_opt {
    match run_wasm_opt(output) {
        Ok(post_size) => {
            let pct = 100.0 * (pre_size - post_size) as f64 / pre_size as f64;
            eprintln!("Built {} ({} bytes → {} bytes, -{:.1}%)",
                      output, pre_size, post_size, pct);
        }
        Err(e) => {
            eprintln!("wasm-opt skipped: {}", e);
            eprintln!("Built {} ({} bytes)", output, pre_size);
        }
    }
} else {
    eprintln!("Built {} ({} bytes)", output, pre_size);
}
```

```rust
fn run_wasm_opt(path: &str) -> Result<usize, String> {
    let status = std::process::Command::new("wasm-opt")
        .args(["-O3", "--enable-simd", path, "-o", path])
        .status()
        .map_err(|e| format!("wasm-opt not available ({})", e))?;
    if !status.success() {
        return Err(format!("wasm-opt failed (exit {:?})", status.code()));
    }
    let meta = std::fs::metadata(path).map_err(|e| format!("stat {}: {}", path, e))?;
    Ok(meta.len() as usize)
}
```

### 方針

- **opt-in**: `ALMIDE_WASM_OPT=1` を立てたときだけ起動。デフォルト off の理由は (a) binaryen 未インストール環境で build が落ちない (b) binaryen の挙動変化で debug 再現性が揺れない。
- **in-place**: 一時ファイルを作らず同じパスに書き戻す。
- **失敗時 graceful**: `wasm-opt` が無くても警告だけ出して success させる (CI での破壊回避)。
- **SIMD 保持**: `--enable-simd` を忘れると f64x2 命令が shape 変更 / scalarize されるので必須。

## 検証

```console
$ ALMIDE_WASM_OPT=1 almide build fma_demo.almd --target wasm
Built fma_demo.wasm (3304 bytes → 1093 bytes, -66.9%)

$ wasm-validate fma_demo.wasm
(exit 0)

$ wasm-objdump -h fma_demo.wasm | grep "export\|function"
 export[7]: memory, _start, __alloc, __heap_save, __heap_restore, fma, ...

$ node -e 'WebAssembly.instantiate(require("fs").readFileSync("fma_demo.wasm"))
           .then(m => console.log(m.instance.exports.fma(...)))'
(動作 ✓)

$ almide test
All 201 test file(s) passed
```

| path | size |
|---|---|
| emit 直後 | 3304 bytes |
| +wasm-opt | **1093 bytes** (3.02× 小, -66.9%) |

## 判定

- ✅ opt-in 環境変数で起動、デフォルト off
- ✅ サイズ 67% 削減
- ✅ SIMD (`f64x2.mul` 等) 消滅せず残存
- ✅ module validate + Node で実行 ok
- ✅ 全 201 test pass

## 制約

- binaryen (`wasm-opt`) インストール必須 (`brew install binaryen` / `npm i -g binaryen`)
- opt-in なのでユーザが知らないと恩恵を受けない → lander の `--target wasm` で env を立てるのが次善策

## 次への示唆

1. **lander で default-on** (`--no-wasm-opt` opt-out): deploy 用途なら縮めた方が良い
2. **SIMD bench 再測定**: optimizer によって `v128.load` がさらに束ねられる可能性
3. **`--strip-producers --strip-target-features` で追加削減** (metadata なので安全)
4. **Matrix[T] dtype (f32 x4 SIMD)** が次の本命 — 同じ byte 数で倍の並列度

# 0020 — 最小 WASI 実装 (`fd_write` via console)

**日付**: 2026-04-14
**項目**: effect fn の `println` / `print` を実 console 出力にする — P1-2 の発展 / effect fn 真の動作

## Definition of Done

- Almide の `effect fn` 中で `println("...")` が Node console に出る
- stdout (fd=1) と stderr (fd=2) を区別
- UTF-8 multi-byte (日本語) 対応
- init() 時の `_start` からの出力も動く
- 他の WASI syscalls は従来通り no-op (互換維持)

## WASI `fd_write` 仕様

```
fd_write(fd: i32, iovs_ptr: i32, iovs_len: i32, nwritten_ptr: i32) -> errno
```

- `iovs_ptr` は iovec array のポインタ
- iovec = `{ buf: i32, len: i32 }` で 8 bytes
- 各 iovec のバッファを結合して書く
- `nwritten_ptr` に合計バイト数を書き戻す
- 返値 0 = 成功

## 実装

`generate_esm` preamble の WASI shim を拡張:

```js
if (name === 'fd_write') return (fd, iovs_ptr, iovs_len, nwritten_ptr) => {
  const mem = new DataView(_exports.memory.buffer);
  const bytes = new Uint8Array(_exports.memory.buffer);
  let total = 0;
  const chunks = [];
  for (let i = 0; i < iovs_len; i++) {
    const base = iovs_ptr + i * 8;
    const ptr = mem.getInt32(base, true);
    const len = mem.getInt32(base + 4, true);
    chunks.push(bytes.slice(ptr, ptr + len));
    total += len;
  }
  const combined = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { combined.set(c, off); off += c.length; }
  const text = _decoder.decode(combined);
  const hasNode = typeof process !== 'undefined' && process.stdout && process.stderr;
  if (fd === 2) {
    if (hasNode) process.stderr.write(text); else console.error(text);
  } else {
    if (hasNode) process.stdout.write(text); else console.log(text);
  }
  mem.setInt32(nwritten_ptr, total, true);
  return 0;
};
```

Node 環境では `process.stdout.write` を使う (改行を追加しない)、ブラウザ等では `console.log` に fallback。

## 証拠

### テスト

```console
$ almide test
test result: ok. 72 passed; 0 failed
```

(既存テストは壊れない)

### E2E

```almide
effect fn say_hello(name: String) -> Unit = {
  println("hello, ${name}!")
}

effect fn announce(n: Int) -> Unit = {
  var i = 0
  while i < n {
    println("line ${int.to_string(i)}")
    i = i + 1
  }
}
```

```console
$ node --input-type=module -e "
    import init, { say_hello, announce } from './wasi_test.js';
    await init();
    console.log('[calling say_hello(world)]');
    say_hello('world');
    say_hello('日本語');
    console.log('[calling announce(3)]');
    announce(3);
"
main                          ← init() 時の main() から
[calling say_hello(world)]
hello, world!
hello, 日本語!                ← UTF-8
[calling announce(3)]
line 0
line 1
line 2
```

## 判定

- ✅ DoD 全項目クリア
- ✅ effect fn が実動作する段階に到達
- ✅ UTF-8 multi-byte 通過
- 🟡 他の WASI (fd_read / clock_time_get / environ_*) は未実装。ほとんどのユースケースでは不要だが、将来拡張

## 次への示唆

1. **`@import_js("fetch")` / Web API 連携** (P1-5)
2. **ブラウザ実機検証** (P1-2 残り) — Node で動く ESM をそのまま browser で
3. **nested Record field** (Record 内の named field)
4. **P2 Leapfrog 側に移行**: Matrix[T] zero-copy TypedArray / fusion ベンチ

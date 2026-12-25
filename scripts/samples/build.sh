#!/usr/bin/env bash
# Builds the MIHx01 training samples (harmless, 32-bit Windows) and writes
# src/samples/samples.ts with each file as base64 plus metadata.
# Needs: i686-w64-mingw32-gcc, i686-w64-mingw32-windres, nasm, python3. Optional: upx (for packed.exe).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
OUT="$HERE/build"
CC=i686-w64-mingw32-gcc
WINDRES=i686-w64-mingw32-windres
CFLAGS="-Os -s -fno-asynchronous-unwind-tables -fno-ident -Wall"
export SOURCE_DATE_EPOCH=1766534400   # 2025-12-24T00:00:00Z, reproducible TimeDateStamp
rm -rf "$OUT"; mkdir -p "$OUT"
cd "$HERE"

$WINDRES -O coff trainer01.rc -o "$OUT/trainer01.res"

# trainer01.exe: ASLR + NX, keeps .reloc, has a CodeView (RSDS) debug entry
$CC $CFLAGS trainer01.c "$OUT/trainer01.res" -o "$OUT/trainer01.exe" \
  -Wl,--dynamicbase,--nxcompat,--enable-reloc-section,--pdb=trainer01.pdb \
  -lwininet -lws2_32 -ladvapi32 -luser32
# trainer01_fixed.exe: fixed base 0x00400000, relocations stripped
$CC $CFLAGS trainer01.c "$OUT/trainer01.res" -o "$OUT/trainer01_fixed.exe" \
  -Wl,--disable-dynamicbase,--disable-reloc-section,--image-base,0x00400000 \
  -lwininet -lws2_32 -ladvapi32 -luser32
# helper.dll: named exports + one ordinal-only export
$CC $CFLAGS -shared helper.c helper.def -o "$OUT/helper.dll" -Wl,--dynamicbase,--nxcompat
# noexports.dll: no export table at all
$CC $CFLAGS -shared noexports.c -o "$OUT/noexports.dll" -Wl,--exclude-all-symbols,--dynamicbase,--nxcompat
# tlsdemo.exe: TLS callback
$CC $CFLAGS tlsdemo.c -o "$OUT/tlsdemo.exe" -Wl,--dynamicbase,--nxcompat
# crackme01.exe
$CC $CFLAGS crackme01.c -o "$OUT/crackme01.exe" -Wl,--dynamicbase,--nxcompat
# tiny64.exe: hand-made PE32+ (nasm) with ordinal imports, delay import, forwarder export, synthetic Rich header
nasm -f bin tiny64.asm -o "$OUT/tiny64.exe"
python3 "$HERE/add_rich.py" "$OUT/tiny64.exe"
# overlay.exe: trainer01 + 4 KB appended blob (marker + PNG)
python3 "$HERE/make_png.py" "$OUT/overlay.bin"
cat "$OUT/trainer01.exe" "$OUT/overlay.bin" > "$OUT/overlay.exe"
# packed.exe: UPX-packed trainer01 (optional)
if command -v upx >/dev/null 2>&1; then
  cp "$OUT/trainer01_fixed.exe" "$OUT/packed.exe"
  upx -q --best --force "$OUT/packed.exe" >/dev/null
else
  echo "upx not found: packed.exe skipped" >&2
fi
rm -f "$OUT"/*.res "$OUT"/overlay.bin "$HERE"/*.pdb "$OUT"/*.pdb
python3 "$HERE/write_samples_ts.py" "$OUT" "$ROOT/src/samples/samples.ts"
ls -l "$OUT"

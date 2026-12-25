"""Writes a tiny valid PNG (8x8, MIHx01 purple) and the overlay blob."""
import struct, sys, zlib

def png(w=8, h=8, rgb=(0x6a, 0x3d, 0xe8)):
    raw = b''.join(b'\x00' + bytes(rgb) * w for _ in range(h))
    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))

out = sys.argv[1]
marker = b'MIHX01-OVERLAY-START\x00Appended data is not part of any section. MIH{data_after_the_end}\x00'
blob = marker + png() + b'\x00' * 16 + b'MIHX01-OVERLAY-END\x00'
blob += bytes((i * 37 + 11) & 0xff for i in range(4096 - len(blob)))  # deterministic filler to 4 KB
assert len(blob) == 4096
open(out, 'wb').write(blob)

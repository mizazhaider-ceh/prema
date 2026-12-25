"""Adds a synthetic Rich header at 0x80 of a PE whose stub area there is zero.
The entries are made-up but well-formed; the checksum key follows the usual
algorithm (DOS header bytes rotated by position, e_lfanew skipped, plus each
comp id rotated by its count)."""
import struct, sys

def rol(v, n):
    n &= 31
    v &= 0xffffffff
    return ((v << n) | (v >> (32 - n))) & 0xffffffff if n else v

ENTRIES = [  # (product id, build, count)
    (0x0104, 30148, 2),   # C objects
    (0x0105, 30148, 1),   # C++ objects
    (0x0103, 30148, 3),   # MASM objects
    (0x0102, 30148, 1),   # linker
]
path = sys.argv[1]
data = bytearray(open(path, 'rb').read())
start = 0x80
csum = start
for i in range(start):
    if 0x3C <= i < 0x40:
        continue
    csum = (csum + rol(data[i], i)) & 0xffffffff
for prod, build, count in ENTRIES:
    csum = (csum + rol((prod << 16) | build, count)) & 0xffffffff
key = csum
blob = struct.pack('<4I', 0x536E6144 ^ key, key, key, key)
for prod, build, count in ENTRIES:
    blob += struct.pack('<II', ((prod << 16) | build) ^ key, count ^ key)
blob += b'Rich' + struct.pack('<I', key)
lfanew = struct.unpack_from('<I', data, 0x3C)[0]
assert start + len(blob) <= lfanew and not any(data[start:start + len(blob)])
data[start:start + len(blob)] = blob
open(path, 'wb').write(bytes(data))

#!/usr/bin/env python3
"""Generate LilGree Agent's original geometric icon. Pure stdlib (runs in CI on win/mac)."""
import math, os, struct, zlib

S = 1024
K = S / 512  # scale factor vs original 512 design
top, mid, bot = (255, 143, 77), (239, 98, 42), (213, 65, 20)
rows = []
cx = cy = S / 2
for y in range(S):
    row = bytearray(b"\x00")
    t = y / S
    if t < 0.55:
        base = tuple(int(top[i] + (mid[i] - top[i]) * t / 0.55) for i in range(3))
    else:
        base = tuple(int(mid[i] + (bot[i] - mid[i]) * (t - 0.55) / 0.45) for i in range(3))
    for x in range(S):
        # rounded-square alpha
        r, m = 110*K, 20*K
        dx = max(m + r - x, x - (S - m - r), 0)
        dy = max(m + r - y, y - (S - m - r), 0)
        a = 0 if (x < m or x >= S - m or y < m or y >= S - m or dx * dx + dy * dy > r * r) else 255
        col = base
        d = math.hypot(x - cx, y - cy)
        theta = (math.atan2(y-cy, x-cx)+math.pi/12) % (math.pi/6) - math.pi/12
        near = max(65*K, min(177*K, d*math.cos(theta)))
        if math.hypot(d*math.cos(theta)-near,d*math.sin(theta))<24*K:
            col=(255,253,246)
        row += bytes((*col, a))
    rows.append(bytes(row))

def chunk(tag, data):
    c = struct.pack(">I", len(data)) + tag + data
    return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

png = (b"\x89PNG\r\n\x1a\n"
       + chunk(b"IHDR", struct.pack(">IIBBBBB", S, S, 8, 6, 0, 0, 0))
       + chunk(b"IDAT", zlib.compress(b"".join(rows), 9))
       + chunk(b"IEND", b""))
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "build", "icon.png")
os.makedirs(os.path.dirname(out), exist_ok=True)
with open(out, "wb") as f:
    f.write(png)
print("wrote", out, len(png), "bytes")

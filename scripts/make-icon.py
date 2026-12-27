#!/usr/bin/env python3
"""Generate LilGree Agent's original geometric icon. Pure stdlib (runs in CI on win/mac)."""
import os, struct, zlib
import xml.etree.ElementTree as ET

# Rasterize the same simple M/L/Q/Z mark used by the browser, at 2x antialiasing.
logo = ET.parse(os.path.join(os.path.dirname(__file__), '..', 'src', 'renderer', 'mark.svg')).getroot()
tile, letter, sun = logo
def color(shape):
    return bytes.fromhex(shape.get("fill")[1:]) + b"\xff"
def point():
    return float(next(tokens)), float(next(tokens))
tokens = iter(letter.get('d').split())
vertices = []
for op in tokens:
    if op in ('M','L'):
        vertices.append(point())
    elif op == 'Q':
        a,b = vertices[-1]
        c,d = point()
        x,y = point()
        for step in range(1,33):
            t = step/32
            vertices.append(((1-t)**2*a + 2*(1-t)*t*c + t*t*x,
                             (1-t)**2*b + 2*(1-t)*t*d + t*t*y))
    elif op != 'Z':
        raise ValueError(op)

S = 1024
bg,fg,accent = map(color,logo)
radius = float(tile.get('rx'))
cx,cy,r = [float(sun.get(k)) for k in ('cx','cy','r')]
def line(j):
    y = (j + .5 - 80) / 29.5
    scan = bytearray(8*S)
    if not 0 <= y < 64:
        return scan
    def span(l,r,rgba):
        start,end = round(l*29.5+80),round(r*29.5+80)
        scan[start*4:end*4] = rgba*(end-start)
    edge = max(0,radius-min(y,64-y))
    pad = radius - (radius**2-edge**2)**.5
    span(pad,64-pad,bg)
    hits = sorted(a+(y-b)*(c-a)/(d-b)
                  for (a,b),(c,d) in zip(vertices, vertices[1:]+vertices[:1])
                  if (b<=y<d or d<=y<b))
    for l,h in zip(hits[::2],hits[1::2]):
        span(l,h,fg)
    if abs(y-cy)<r:
        delta = (r*r-(y-cy)**2)**.5
        span(cx-delta,cx+delta,accent)
    return scan

rows=[]
for j in range(0,2*S,2):
    first,second=line(j),line(j+1)
    rows.append(b"\0"+bytes((first[i]+first[i+4]+second[i]+second[i+4]+2)//4
                   for x in range(0,8*S,8) for i in range(x,x+4)))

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

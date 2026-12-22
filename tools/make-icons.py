# icon.svg と同じ絵を PNG にする（PWA 用）。使い方: python tools/make-icons.py
from PIL import Image, ImageDraw
import math, os
OUT = os.path.join(os.path.dirname(__file__), '..', 'icons')
N = 2048; K = N / 64

def draw():
    im = Image.new('RGB', (N, N)); d = ImageDraw.Draw(im)
    a, b = (79, 163, 232), (191, 227, 247)
    for y in range(N):
        k = min(1, y / N / 0.7)
        d.line([(0, y), (N, y)], fill=tuple(round(p + (q - p) * k) for p, q in zip(a, b)))
    d.ellipse([(32 - 15) * K, (35 - 15) * K, (32 + 15) * K, (35 + 15) * K], fill=(255, 194, 26))
    q = lambda p0, p1, p2, t: tuple((1 - t) ** 2 * u + 2 * t * (1 - t) * v + t * t * w for u, v, w in zip(p0, p1, p2))
    hill = [q((0, 44), (16, 36), (32, 41), i / 60) for i in range(61)] + [q((32, 41), (48, 46), (64, 38), i / 60) for i in range(61)]
    d.polygon([(x * K, y * K) for x, y in hill + [(64, 64), (0, 64)]], fill=(20, 33, 61))
    return im

base = draw()
for name, size, rounded in [('icon-192', 192, True), ('icon-512', 512, True), ('maskable-512', 512, False), ('apple-180', 180, False)]:
    im = base.copy()
    if rounded:
        m = Image.new('L', (N, N), 0); ImageDraw.Draw(m).rounded_rectangle([0, 0, N - 1, N - 1], 15 * K, fill=255); im.putalpha(m)
    im.resize((size, size), Image.LANCZOS).save(os.path.join(OUT, name + '.png'), optimize=True)

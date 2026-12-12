"""Génère build/icon.ico (carré arrondi dégradé + « N » blanc)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

S = 1024
out = Path(__file__).resolve().parent.parent / 'build'
out.mkdir(exist_ok=True)

grad = Image.new('RGBA', (S, S))
px = grad.load()
for y in range(S):
    for x in range(S):
        t = (x + y) / (2 * S)
        r = int(70 + (170 - 70) * t)
        g = int(110 + (80 - 110) * t)
        b = int(255 + (240 - 255) * t)
        px[x, y] = (r, g, b, 255)

mask = Image.new('L', (S, S), 0)
ImageDraw.Draw(mask).rounded_rectangle((40, 40, S - 40, S - 40), radius=230, fill=255)
icon = Image.new('RGBA', (S, S), (0, 0, 0, 0))
dark = Image.new('RGBA', (S, S), (10, 12, 20, 255))
icon.paste(grad, (0, 0), mask)
inner = Image.new('L', (S, S), 0)
ImageDraw.Draw(inner).rounded_rectangle((110, 110, S - 110, S - 110), radius=170, fill=255)
icon.paste(dark, (0, 0), inner)

glyph = Image.new('L', (S, S), 0)
d = ImageDraw.Draw(glyph)
w = 92
pts = [(330, 700), (330, 324), (694, 700), (694, 324)]
d.line(pts, fill=255, width=w, joint='curve')
for p in (pts[0], pts[-1]):
    d.ellipse((p[0] - w / 2, p[1] - w / 2, p[0] + w / 2, p[1] + w / 2), fill=255)
glow = glyph.filter(ImageFilter.GaussianBlur(28))
icon.paste(Image.new('RGBA', (S, S), (140, 170, 255, 150)), (0, 0), glow)
icon.paste(Image.new('RGBA', (S, S), (255, 255, 255, 255)), (0, 0), glyph)

icon.save(out / 'icon.png')
icon.save(out / 'icon.ico', sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
print(out / 'icon.ico')

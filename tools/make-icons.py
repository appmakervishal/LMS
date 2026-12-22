"""Generate all app/site icons (original artwork: an open book with a saffron spark)."""
import os
from PIL import Image, ImageDraw

INK = (35, 47, 120, 255)
SAFFRON = (238, 170, 20, 255)
PAPER = (255, 255, 255, 255)

def draw(size, maskable=False, rounded=True):
    S = size * 4  # supersample
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if maskable:
        d.rectangle([0, 0, S, S], fill=INK)
        k = 0.62
    else:
        d.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=INK)
        k = 0.78
    cx, cy = S / 2, S / 2 + S * 0.03
    w, hgt = S * 0.56 * k / 0.78, S * 0.36 * k / 0.78
    # open book: two pages
    left = [(cx, cy - hgt * 0.35), (cx - w / 2, cy - hgt * 0.55), (cx - w / 2, cy + hgt * 0.45), (cx, cy + hgt * 0.65)]
    right = [(cx, cy - hgt * 0.35), (cx + w / 2, cy - hgt * 0.55), (cx + w / 2, cy + hgt * 0.45), (cx, cy + hgt * 0.65)]
    d.polygon(left, fill=PAPER)
    d.polygon(right, fill=(226, 230, 250, 255))
    # text lines
    for i in range(3):
        y = cy - hgt * 0.18 + i * hgt * 0.2
        d.line([(cx - w * 0.40, y - hgt * 0.04 * (1 - i * 0.1)), (cx - w * 0.07, y + hgt * 0.04)], fill=(160, 170, 220, 255), width=max(2, int(S * 0.012)))
        d.line([(cx + w * 0.07, y + hgt * 0.04), (cx + w * 0.40, y - hgt * 0.04 * (1 - i * 0.1))], fill=(140, 150, 205, 255), width=max(2, int(S * 0.012)))
    # saffron spark above book
    sx, sy, r = cx, cy - hgt * 0.95, S * 0.085 * k / 0.78
    d.polygon([(sx, sy - r * 1.5), (sx + r * 0.42, sy - r * 0.42), (sx + r * 1.5, sy), (sx + r * 0.42, sy + r * 0.42), (sx, sy + r * 1.5), (sx - r * 0.42, sy + r * 0.42), (sx - r * 1.5, sy), (sx - r * 0.42, sy - r * 0.42)], fill=SAFFRON)
    return im.resize((size, size), Image.LANCZOS)

def save(img, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path)

root = os.path.join(os.path.dirname(__file__), '..')
site = os.path.join(root, 'student-site', 'icons')
save(draw(192), os.path.join(site, 'icon-192.png'))
save(draw(512), os.path.join(site, 'icon-512.png'))
save(draw(512, maskable=True), os.path.join(site, 'icon-maskable-512.png'))

res = os.path.join(root, 'admin-app', 'res')
for folder, px in [('mipmap-mdpi', 48), ('mipmap-hdpi', 72), ('mipmap-xhdpi', 96), ('mipmap-xxhdpi', 144), ('mipmap-xxxhdpi', 192)]:
    save(draw(px), os.path.join(res, folder, 'ic_launcher.png'))
print('icons done')

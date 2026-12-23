"""Put the school's own logo everywhere.

    python3 tools/set-logo.py path/to/school-logo.png

Writes img/logo.png for the student website and the admin app (shown on the sign-in
pages and the student sidebar), the website / home-screen icons, and the Android
launcher icons.  Then rebuild the admin app (admin-app/build.sh) and publish the website.
Optional:  --root <folder>  to write somewhere else (used by the tests).
"""
import os, sys
from PIL import Image

args = sys.argv[1:]
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
if '--root' in args:
    i = args.index('--root'); root = args[i + 1]; del args[i:i + 2]
if len(args) != 1 or not os.path.isfile(args[0]):
    sys.exit(__doc__)
src = Image.open(args[0]).convert('RGBA')
bbox = src.getbbox()
if bbox: src = src.crop(bbox)                     # trim empty margins

def fit(canvas, pad, bg=None, radius=0):
    """logo centred on a square canvas, `pad` = share of the side left empty around it"""
    S = canvas * 4
    im = Image.new('RGBA', (S, S), bg or (0, 0, 0, 0))
    if bg and radius:
        from PIL import ImageDraw
        im = Image.new('RGBA', (S, S), (0, 0, 0, 0)); ImageDraw.Draw(im).rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * radius), fill=bg)
    box = int(S * (1 - 2 * pad)); w, h = src.size; k = min(box / w, box / h)
    lg = src.resize((max(1, int(w * k)), max(1, int(h * k))), Image.LANCZOS)
    im.alpha_composite(lg, ((S - lg.width) // 2, (S - lg.height) // 2))
    return im.resize((canvas, canvas), Image.LANCZOS)

def save(img, *parts):
    p = os.path.join(root, *parts); os.makedirs(os.path.dirname(p), exist_ok=True); img.save(p); print('wrote', os.path.normpath(p))

WHITE = (255, 255, 255, 255)
for site in (('student-site',), ('admin-app', 'assets', 'www')):
    save(fit(256, 0.02), *site, 'img', 'logo.png')
save(fit(192, 0.10, WHITE, 0.22), 'student-site', 'icons', 'icon-192.png')
save(fit(512, 0.10, WHITE, 0.22), 'student-site', 'icons', 'icon-512.png')
save(fit(512, 0.22, WHITE), 'student-site', 'icons', 'icon-maskable-512.png')
for d, n in (('mdpi', 48), ('hdpi', 72), ('xhdpi', 96), ('xxhdpi', 144), ('xxxhdpi', 192)):
    save(fit(n, 0.08, WHITE, 0.22), 'admin-app', 'res', 'mipmap-' + d, 'ic_launcher.png')
print('Done. Rebuild the APK and publish the student-site folder.')

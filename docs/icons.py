"""Makes every icon from docs/logo.png. Run it from this repository's folder after changing the logo: python3 docs/icons.py (needs Pillow and numpy)."""
from PIL import Image, ImageDraw
import numpy as np
L = Image.LANCZOS; art = Image.open('docs/logo.png').convert('RGB'); assert art.size == (1024, 1024)

# the rings and the sleeve, carried on past the logo's edges
y, x = np.mgrid[:1536, :1536].astype(np.float32) + .5; x -= 256; y -= 256
def put(im, c, a): return im + (np.array(c, np.float32) - im) * np.clip(a, 0, 1)[..., None]
im = np.empty((1536, 1536, 3), np.float32); im[:] = (35, 35, 35); r = np.hypot(x - 512, y - 512)
for at in (475.5, 675.7, 875.9): im = put(im, (45, 45, 45), 4.5 - np.abs(r - at))
im = put(im, (214, 172, 39), y - 550)
out, inn = np.hypot(x + 190, y - 828) - 490, np.hypot(x + 195, y - 828) - 411
im = put(im, (196, 150, 34), np.minimum(np.minimum(.5 - out, inn + .5), y - 550))
im[256:1280, 256:1280] = np.asarray(art); wide = Image.fromarray(im.round().astype('uint8'))
wide.resize((648, 648), L).save('res/drawable-nodpi/logo.png', optimize=True)  # Android shows the middle two thirds, and moves it about

def rounded(size, edge, corner):  # computers: rounded corners, with the margin a Mac expects
    n = size * 4; inner = n - 2 * edge * 4; m = Image.new('L', (n, n)); ImageDraw.Draw(m).rounded_rectangle((edge * 4, edge * 4, n - edge * 4 - 1, n - edge * 4 - 1), corner * 4, fill=255)
    k = 1024 / (inner / 4); c = 768 - 512 - edge * k; o = wide.resize((size, size), L, (c, c, c + size * k, c + size * k)).convert('RGBA'); o.putalpha(m.resize((size, size), L)); return o
big = rounded(1024, 100, 185); big.resize((512, 512), L).save('desktop/icon.png'); big.save('desktop/icon.icns')
rounded(1024, 0, 190).resize((256, 256), L).save('docs/icon.png', optimize=True)
rounded(1024, 24, 180).save('windows/icon.ico', sizes=[(s, s) for s in (16, 20, 24, 32, 40, 48, 64, 128, 256)])
for name, s in (('60@2x', 120), ('60@3x', 180), ('76@2x~ipad', 152), ('83.5@2x~ipad', 167)): art.resize((s, s), L).save(f'ios/icons/Icon{name}.png', optimize=True)

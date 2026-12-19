#!/usr/bin/env python3
"""Draws assets/og-image.png (1200x630), the picture shown when a link to the site is shared: the name from js/config.js
as grains of sand on the dark backdrop, like the home page's hero.
Usage (after changing the name in js/config.js):   python3 tools/make-og-image.py          Needs: pip install pillow numpy"""
import os, re, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
name = (re.search(r"name:\s*'([^']*)'", open(os.path.join(root, 'js/config.js'), encoding='utf8').read()) or [0, 'Portfolio'])[1]
W, H = 1200, 630
rng = np.random.default_rng(7)

# backdrop: the lit-from-the-middle gradient of the site (--bg-glow), plus a vignette
y, x = np.mgrid[0:H, 0:W]
d = np.clip(np.hypot((x - W / 2) / (W * .62), (y - H / 2) / (H * .9)), 0, 1)
bg = np.where(d[..., None] < .5, 0x22 + (0x14 - 0x22) * d[..., None] / .5, 0x14 + (0x09 - 0x14) * (d[..., None] - .5) / .5)
img = np.repeat(bg, 3, axis=2).astype(float)

# the name, as a mask, the biggest bold line that fits
font_path = next(p for p in ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 'C:/Windows/Fonts/arialbd.ttf',
                             '/System/Library/Fonts/Supplemental/Arial Bold.ttf', '/Library/Fonts/Arial Bold.ttf'] if os.path.exists(p))
size = 260
while size > 40:
    font = ImageFont.truetype(font_path, size)
    box = font.getbbox(name)
    if box[2] - box[0] <= W * .82 and box[3] - box[1] <= H * .55: break
    size -= 4
mask = Image.new('L', (W, H), 0)
ImageDraw.Draw(mask).text(((W - (box[2] - box[0])) / 2 - box[0], (H - (box[3] - box[1])) / 2 - box[1]), name, font=font, fill=255)
m = np.asarray(mask) > 128

# sand: most of the lettering's pixels become grains of warm grey; a few strays are blown away from it
ys, xs = np.nonzero(m)
keep = rng.random(len(xs)) < .8
ys, xs = ys[keep], xs[keep]
angle = rng.uniform(0, 6.283, len(xs)); stray = rng.random(len(xs)) < .06
dist = np.where(stray, rng.uniform(4, 40, len(xs)), rng.normal(0, .7, len(xs)))
gx = np.clip((xs + np.cos(angle) * dist).astype(int), 0, W - 1); gy = np.clip((ys + np.sin(angle) * dist * .8).astype(int), 0, H - 1)
shade = rng.uniform(185, 245, len(gx))[:, None] * np.array([1, .97, .9])
img[gy, gx] = shade

# film grain over everything, like the site
img += rng.normal(0, .8, (H, W, 1))
# a 48-colour palette keeps the file small (some apps, e.g. WhatsApp, skip preview images over about 300 KB)
Image.fromarray(np.clip(img, 0, 255).astype('uint8')).quantize(colors=48, dither=Image.Dither.NONE).save(os.path.join(root, 'assets/og-image.png'), optimize=True)
print(f'assets/og-image.png written for "{name}"')

# scenes/<scene>-<k>x.png: the frieren pixel layout's stage strips (mods/pixel-party/scenes: 512x36 art pixels, stored
# at 2x) at 2k device pixels per art pixel, so a strip drawn at k points per art pixel is sharp on a 2x (Retina) screen.
# usage: python build_scenes.py <frieren mods/pixel-party/scenes> <out dir>
import sys, glob, os, numpy as np
from PIL import Image
src, out = sys.argv[1:3]
os.makedirs(out, exist_ok=True)
for p in sorted(glob.glob(f'{src}/*.png')):
    im = Image.open(p).convert('RGB'); a = np.asarray(im)
    assert im.size == (1024, 72) and (a[::2, ::2] == a[1::2, 1::2]).all(), p
    art = Image.fromarray(np.ascontiguousarray(a[::2, ::2]))
    name = os.path.basename(p)[:-4]
    for k in (1, 2):
        art.resize((512 * 2 * k, 36 * 2 * k), Image.NEAREST).save(f'{out}/{name}-{k}x.png', optimize=True)

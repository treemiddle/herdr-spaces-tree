# The mascot party's sprites as animated WebP (lossless, alpha), one per character and motion, drawn by the frieren
# build's anim.py (card frames, 36x32 art pixels) and scaled up by nearest neighbour.
# usage: python build_sprites.py <frieren build dir (CHO-kr/frieren mods/pixel-party/build, with the mascot spr/)> <out dir> [scale]
import sys, os
import numpy as np
from PIL import Image
build, out = sys.argv[1:3]
scale = int(sys.argv[3]) if len(sys.argv) > 3 else 4
sys.path.insert(0, build)
import anim
MOTIONS = ['stand', 'rest', 'think', 'cast', 'read', 'write', 'fly', 'summon', 'alert', 'victory']
os.makedirs(out, exist_ok=True)
for n in anim.NAMES:
    poses, anchors = anim.load(n, f'{build}/spr')
    anims = anim.animations(n, poses, anchors)
    for m in MOTIONS:
        ms, fl = anims[m]
        frames = [Image.fromarray(np.ascontiguousarray(f(anim.SOLO_W))) for f in fl]
        frames = [im.resize((im.width * scale, im.height * scale), Image.NEAREST) for im in frames]
        frames[0].save(f'{out}/{n}-{m}.webp', save_all=True, append_images=frames[1:], duration=ms, loop=0,
                       lossless=True, quality=100, method=6)
    print(n, 'ok')

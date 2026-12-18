# The tab strip's mascot faces: the head of each mascot's idle pose (the rows above its neck), trimmed, centred on a
# square with no background, scaled up by nearest neighbour.
# usage: python build_faces.py <spr dir with <id>.npz> <out dir> [scale]
import sys, os
import numpy as np
from PIL import Image
spr, out = sys.argv[1:3]
scale = int(sys.argv[3]) if len(sys.argv) > 3 else 4
HEAD = {'yellow': 19, 'blue': 18, 'white': 18, 'pink': 16, 'black': 16}  # rows from the top that make the head
WIDE = {'pink': 24}  # columns of the head (the squirrel's tail stands up beside it)
os.makedirs(out, exist_ok=True)
for cid, rows in HEAD.items():
    a = np.load(f'{spr}/{cid}.npz')['idle'][:rows]
    ys, xs = np.nonzero(a[..., 3])
    a = a[ys.min():ys.max() + 1, xs.min():xs.max() + 1][:, :WIDE.get(cid)]
    ys, xs = np.nonzero(a[..., 3])
    a = a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    h, w = a.shape[:2]
    n = max(h, w)
    sq = np.zeros((n, n, 4), np.uint8)
    sq[n - h:, (n - w) // 2:(n - w) // 2 + w] = a  # sitting on the bottom edge
    Image.fromarray(sq).resize((n * scale, n * scale), Image.NEAREST).save(f'{out}/{cid}.png')
    print(cid, w, h)

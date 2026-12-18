# glyphs/<name>.png + glyphs/glyphs.js: every glyph of the frieren battle stage's fonts (the five characters' battle
# fonts, Monsters, Fx, Props, Special) as one picture per font, so the stage can be drawn with image() on macOS, where
# Herdr draws color fonts in one color. Glyphs are 32 art pixels tall; a sheet is stored at 4 pixels per art pixel (the
# stage is drawn at 2 points per art pixel, on a 2x screen). glyphs.js says where each code point's cell is.
# The atlases (atlas_<name>.npz: hex code point -> RGBA array) come from the frieren build: anim.py (the characters)
# and stage_art.py (monsters, fx, props, special).
# usage: python build_glyphs.py <atlas dir> <out dir>
import sys, os, json, glob
import numpy as np
from PIL import Image
src, out = sys.argv[1:3]
os.makedirs(out, exist_ok=True)
ROW = 1000  # art pixels a shelf
FAMILY = {'yellow': 'Yellow', 'blue': 'Blue', 'white': 'White', 'pink': 'Pink', 'black': 'Black',
          'monsters': 'Monsters', 'fx': 'Fx', 'props': 'Props', 'special': 'Special'}
sheets = {}
for name, fam in FAMILY.items():
    a = np.load(f'{src}/atlas_{name}.npz')
    keys = sorted(a.files, key=lambda k: int(k, 16))
    cells, x, y, H = {}, 0, 0, 32
    for k in keys:
        g = a[k]
        assert g.shape[0] == H and g.ndim == 3, (name, k, g.shape)
        w = g.shape[1]
        if x + w > ROW:
            x, y = 0, y + H + 1
        cells[int(k, 16)] = (x, y, w)
        x += w + 1
    sw, sh = ROW, y + H
    sheet = np.zeros((sh, sw, 4), np.uint8)
    for k in keys:
        cx, cy, w = cells[int(k, 16)]
        sheet[cy:cy + H, cx:cx + w] = a[k]
    Image.fromarray(sheet).resize((sw * 4, sh * 4), Image.NEAREST).save(f'{out}/{name}.png', optimize=True)
    sheets[f'FrierenDot6 {fam}'] = {'src': f'mods/mascot-party/glyphs/{name}.png', 'w': sw, 'h': sh,
                                    'at': {str(cp): list(v) for cp, v in cells.items()}}
    print(name, len(keys), f'{sw}x{sh}')
with open(f'{out}/glyphs.js', 'w', encoding='utf-8', newline='\n') as f:
    f.write('// Made by build/build_glyphs.py: font family -> { src: its sheet, w, h: its size in art pixels, at: { code point:\n'
            '// [x, y, width] of its cell (32 art pixels tall) } }.\n')
    f.write('export const GLYPHS = ' + json.dumps(sheets, separators=(',', ':')) + ';\n')

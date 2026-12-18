# The mascot party's sprites: one animated WebP per mascot and motion (sprites/<id>-<motion>.webp), made from the
# mascot's standing pose (poses/<id>.png, 36x32 art pixels), centred on a 44x32 frame, with small props drawn here: a book to read, a pencil to
# write, a terminal to run a command, a globe for the web, sparkles for subagents, Zzz to sleep, "!" when it needs you,
# confetti when it's done. Frames are scaled up by nearest neighbour.
# usage: python build_sprites.py <poses dir> <sprites dir> [scale]
import sys
from pathlib import Path

from PIL import Image

W, H = 44, 32
PAD = 4  # the pose sits this far in, leaving room for props on both sides
INK = (22, 14, 24, 255)
PAPER = (250, 246, 232, 255)
GOLD = (255, 211, 106, 255)
PINK = (255, 111, 145, 255)
SKY = (122, 162, 255, 255)
MINT = (127, 212, 138, 255)
LAV = (201, 189, 230, 255)
WHITE = (255, 255, 255, 255)
CLEAR = (0, 0, 0, 0)

# Props as rows of characters: "." clear, "o" ink, then the colors below.
PALETTE = {".": CLEAR, "o": INK, "w": WHITE, "p": PAPER, "g": GOLD, "r": PINK, "b": SKY, "m": MINT, "l": LAV}
BOOK = [
    "ooooooooooo",
    "opppppopppo",
    "opllpppllpo",
    "opppppopppo",
    "opllpopllpo",
    "ooooooooooo",
]
BOOK_TURN = [
    "......o....",
    "ooooopppooo",
    "oppppplpppo",
    "opllppppppo",
    "opppppplppo",
    "ooooooooooo",
]
PENCIL = [
    "...oo",
    "..ogo",
    ".ogo.",
    "ogo..",
    "oo...",
    "o....",
]
TERMINAL = [
    "ooooooooo",
    "olllllllo",
    "o.......o",
    "ow......o",
    "o.w.....o",
    "ow.ww...o",
    "ooooooooo",
]
TERMINAL_OFF = [
    "ooooooooo",
    "olllllllo",
    "o.......o",
    "ow......o",
    "o.w.....o",
    "ow......o",
    "ooooooooo",
]
GLOBE = [
    ".ooo.",
    "obmbo",
    "ommbo",
    "obbmo",
    ".ooo.",
]
SPARK = [
    ".g.",
    "gwg",
    ".g.",
]
ALERT = [
    "ooooo",
    "orwro",
    "orwro",
    "orrro",
    "orwro",
    "ooooo",
    "..o..",
]
Z_SMALL = ["ww", ".w", "ww"]
Z_BIG = ["www", "..w", ".w.", "w..", "www"]
DOT = ["oo", "ow", "oo"]
BUBBLE = [
    ".ooooooo.",
    "owwwwwwwo",
    "owowowowo",
    "owwwwwwwo",
    ".ooooooo.",
    "..oo.....",
    ".o.......",
]


def stamp(img, art, x, y):
    for j, row in enumerate(art):
        for i, ch in enumerate(row):
            c = PALETTE[ch]
            if c[3] and 0 <= x + i < W and 0 <= y + j < H:
                img.putpixel((x + i, y + j), c)


def frame(pose, dx=0, dy=0, props=()):
    img = Image.new("RGBA", (W, H), CLEAR)
    img.alpha_composite(pose, (PAD + dx, dy))
    for art, x, y in props:
        stamp(img, art, x, y)
    return img


def motions(pose):
    left, top, right, _ = pose.getbbox()
    left, right = left + PAD, right + PAD
    mid = (left + right) // 2
    return {
        "stand": ([frame(pose), frame(pose, dy=1)], 700),
        "rest": ([frame(pose, dy=1, props=[(Z_SMALL, W - 6, 8 - 3 * k)]) for k in range(3)]
                 + [frame(pose, dy=1, props=[(Z_BIG, W - 5, 0)])], 550),
        "think": ([frame(pose, props=[(BUBBLE, W - 9, 0)])] * 1
                  + [frame(pose, props=[(DOT, W - 7 + 2 * i, 9 + 2 * i) for i in range(k)]) for k in (1, 2)], 420),
        "cast": ([frame(pose, props=[(TERMINAL if k % 2 == 0 else TERMINAL_OFF, W - 9, H - 9)]) for k in range(2)]
                 + [frame(pose, dy=1, props=[(TERMINAL, W - 9, H - 9)])], 300),
        "read": ([frame(pose, props=[(BOOK, mid - 5, H - 7)]), frame(pose, props=[(BOOK_TURN, mid - 5, H - 7)])], 480),
        "write": ([frame(pose, props=[(PENCIL, W - 6, H - 13 + k)]) for k in (0, 2, 1)], 230),
        "fly": ([frame(pose, dy=d, props=[(GLOBE, x, y)])
                 for d, (x, y) in zip((0, -1, 0, 1), ((right - 2, top), (mid - 2, max(0, top - 4)), (left - 2, top), (mid - 2, top + 6)))], 260),
        "summon": ([frame(pose, props=[(SPARK, x, y) for x, y in spots]) for spots in
                    (((left, top),), ((left, top), (right - 3, top + 4)), ((left, top), (right - 3, top + 4), (mid - 1, max(0, top - 3)))) ]
                   + [frame(pose)], 300),
        "alert": ([frame(pose, dx=-1, props=[(ALERT, W - 6, 1)]), frame(pose, dx=1, props=[(ALERT, W - 6, 0)])], 220),
        "victory": ([frame(pose, dy=-2 if k % 2 else 0, props=[(["g"], (left + 7 * k) % W, (3 + 5 * k) % 10),
                                                              (["r"], (right - 5 * k) % W, (6 + 3 * k) % 10),
                                                              (["b"], (mid + 9 * k) % W, (1 + 4 * k) % 10)]) for k in range(4)], 200),
    }


def main(poses, out, scale=4):
    out.mkdir(parents=True, exist_ok=True)
    for path in sorted(poses.glob("*.png")):
        pose = Image.open(path).convert("RGBA")
        for name, (frames, ms) in motions(pose).items():
            big = [f.resize((W * scale, H * scale), Image.NEAREST) for f in frames]
            big[0].save(out / f"{path.stem}-{name}.webp", save_all=True, append_images=big[1:], duration=ms, loop=0,
                        lossless=True)


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]), int(sys.argv[3]) if len(sys.argv) > 3 else 4)

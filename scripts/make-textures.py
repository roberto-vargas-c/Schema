"""Render the material textures used by the Material board plug-in.

Every texture is drawn here from noise and simple geometry, so the images are
our own work and ship under the project's licence: no third-party photos, no
attribution to carry. Output goes to public/textures/<id>.webp, 768 px square.
Each texture is fixed by its seed, so re-running gives the same files.

Run with: python3 scripts/make-textures.py   (prints each texture's average
colour, which MATERIAL_LIBRARY uses for tags). Needs numpy and Pillow.
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parent.parent / "public" / "textures"
N = 768


# ---------------------------------------------------------------- helpers

def noise(rng, cells_x, cells_y=None, w=N, h=N):
    """Smooth value noise in 0..1: a random grid of cells, scaled up bicubically."""
    cells_y = cells_y or cells_x
    grid = (rng.random((cells_y + 3, cells_x + 3)) * 255).astype(np.uint8)
    big = Image.fromarray(grid).resize((int(w * (cells_x + 3) / cells_x), int(h * (cells_y + 3) / cells_y)), Image.BICUBIC)
    a = np.asarray(big, dtype=np.float32)[: h, : w] / 255
    return a


def fbm(rng, base, octaves=5, w=N, h=N, stretch=1.0):
    """Fractal noise: octaves of value noise, each twice as fine and half as strong."""
    out, amp, total = np.zeros((h, w), np.float32), 1.0, 0.0
    for i in range(octaves):
        c = base * 2 ** i
        out += amp * noise(rng, max(1, int(c / stretch)), c, w, h)
        total += amp
        amp *= 0.5
    out /= total
    return (out - out.min()) / (out.max() - out.min() + 1e-6)


def grain(rng, strength, w=N, h=N):
    """Fine per-pixel grain, centred on 0."""
    return (rng.random((h, w)).astype(np.float32) - 0.5) * strength


def mix(a, b, t):
    t = np.clip(t, 0, 1)[..., None] if np.ndim(t) else t
    return np.asarray(a, np.float32) * (1 - t) + np.asarray(b, np.float32) * t


def rgb(hex_):
    hex_ = hex_.lstrip("#")
    return np.array([int(hex_[i : i + 2], 16) for i in (0, 2, 4)], np.float32)


def shade(img, f):
    """Multiply an RGB float image by a per-pixel factor."""
    return img * f[..., None]


def save(name, img):
    a = np.clip(img, 0, 255).astype(np.uint8)
    OUT.mkdir(parents=True, exist_ok=True)
    Image.fromarray(a, "RGB").save(OUT / f"{name}.webp", "WEBP", quality=82, method=6)
    m = a.reshape(-1, 3).mean(0)
    print(f"{name:18s} #{int(m[0]):02x}{int(m[1]):02x}{int(m[2]):02x}  {(OUT / f'{name}.webp').stat().st_size // 1024} KB")


# ---------------------------------------------------------------- materials

def oak(rng):
    """Oak boards: long planks with staggered end joints, wavy grain and pores, each board its own tone."""
    rows, img = 6, np.zeros((N, N, 3), np.float32)
    bh = N // rows
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    light, dark = rgb("#d6b07a"), rgb("#9c7444")
    for r in range(rows):
        y0, y1 = r * bh, (r + 1) * bh if r < rows - 1 else N
        joint = int(rng.uniform(0.15, 0.85) * N)
        for seg, (x0, x1) in enumerate(((0, joint), (joint, N))):
            sl = (slice(y0, y1), slice(x0, x1))
            h, w = y1 - y0, x1 - x0
            warp = fbm(rng, 3, 4, w, h) * 9
            ring = np.sin((yy[sl] - y0) * rng.uniform(0.12, 0.2) + warp * 0.6 + rng.uniform(0, 6)) * 0.5 + 0.5
            streak = noise(rng, 2, h // 2, w, h)  # long thin streaks along the board
            pores = (rng.random((h, w)) > 0.985).astype(np.float32)
            pores = np.asarray(Image.fromarray((pores * 255).astype(np.uint8)).resize((w, h)).filter(ImageFilter.BoxBlur(0)), np.float32) / 255
            t = 0.3 + 0.18 * ring ** 4 + 0.35 * streak + rng.uniform(-0.12, 0.12)
            board = mix(light, dark, t)
            board = shade(board, 1 - 0.25 * pores + grain(rng, 0.06, w, h))
            img[sl] = board
        # dark seams: along the board and at the end joint
        img[y0 : y0 + 2] *= 0.55
        img[y0:y1, max(0, joint - 1) : joint + 1] *= 0.6
    img = shade(img, 0.94 + 0.12 * fbm(rng, 2, 3))  # oil sheen
    return img


def concrete(rng):
    """Polished concrete: cloudy grey with exposed fine aggregate and a few pinholes."""
    base = mix(rgb("#b4b0aa"), rgb("#8f8b86"), fbm(rng, 3, 6))
    img = shade(base, 1 + grain(rng, 0.05))
    pil = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(pil)
    for _ in range(1400):  # aggregate
        x, y, r = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(1, 4.5)
        g = int(rng.uniform(105, 205))
        tint = rng.uniform(-8, 8)
        d.ellipse((x - r, y - r * rng.uniform(0.6, 1), x + r, y + r), fill=(int(g + tint), g, int(g - tint)))
    for _ in range(120):  # pinholes
        x, y, r = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(0.8, 2)
        d.ellipse((x - r, y - r, x + r, y + r), fill=(70, 68, 66))
    img = np.asarray(pil.filter(ImageFilter.GaussianBlur(0.6)), np.float32)
    return shade(img, 0.95 + 0.1 * fbm(rng, 1, 3))  # polish sheen


def terrazzo(rng):
    """Terrazzo: off-white binder with marble chips of several colours and sizes."""
    base = mix(rgb("#ece7de"), rgb("#ddd6ca"), fbm(rng, 4, 5))
    pil = Image.fromarray(np.clip(shade(base, 1 + grain(rng, 0.04)), 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(pil)
    chips = ["#7a7570", "#b9a48c", "#d9cbb6", "#4d4a47", "#c98f72", "#9fb0a8", "#efe9df", "#a39c94"]
    for size, count in ((22, 70), (11, 380), (5, 1800)):
        for _ in range(count):
            cx, cy = rng.uniform(-20, N + 20), rng.uniform(-20, N + 20)
            r = size * rng.uniform(0.5, 1.2)
            k = int(rng.integers(5, 9))
            ang = np.sort(rng.uniform(0, 2 * np.pi, k))
            pts = [(cx + np.cos(a) * r * rng.uniform(0.55, 1), cy + np.sin(a) * r * rng.uniform(0.55, 1)) for a in ang]
            c = rgb(chips[int(rng.integers(len(chips)))]) * rng.uniform(0.9, 1.08)
            d.polygon(pts, fill=tuple(int(v) for v in np.clip(c, 0, 255)))
    img = np.asarray(pil.filter(ImageFilter.GaussianBlur(0.5)), np.float32)
    return shade(img, 1 + grain(rng, 0.03))


def brick(rng):
    """Red facing brick in stretcher bond with flush mortar joints; every brick its own fired tone."""
    img = mix(rgb("#c9c2b6"), rgb("#aaa397"), fbm(rng, 10, 3))  # mortar
    img = shade(img, 1 + grain(rng, 0.12))
    course, joint = N / 10.5, 9  # 65 mm brick + 10 mm joint, ~10 courses on the swatch
    length = course * 215 / 75 + 1  # 215 mm brick, keeping the same proportion
    tones = ["#a44d35", "#8f3f2b", "#b35c3f", "#9a4a36", "#7d3a2a", "#b8664a"]
    tex = fbm(rng, 24, 4)
    for r in range(int(N / course) + 1):
        y0 = int(r * course)
        off = -length / 2 if r % 2 else 0
        x = off
        while x < N:
            x0, x1 = int(max(0, x)), int(min(N, x + length - joint))
            y1 = int(min(N, y0 + course - joint))
            if x1 > x0 and y1 > y0:
                c = rgb(tones[int(rng.integers(len(tones)))]) * rng.uniform(0.9, 1.08)
                h, w = y1 - y0, x1 - x0
                f = 0.82 + 0.3 * tex[y0:y1, x0:x1] + grain(rng, 0.14, w, h)
                # a darker, scorched end on some bricks
                if rng.random() < 0.3:
                    f *= np.linspace(0.78, 1, w)[None, :] if rng.random() < 0.5 else np.linspace(1, 0.78, w)[None, :]
                img[y0:y1, x0:x1] = c * f[..., None]
            x += length
    img = np.asarray(Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.7)), np.float32)
    return img


def plaster(rng):
    """Lime plaster: warm white with soft clouding and faint trowel sweeps."""
    base = mix(rgb("#f5f1e8"), rgb("#e3dccd"), fbm(rng, 3, 6) ** 1.4)
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32) / N
    sweep = np.sin((xx * 3 + yy * 1.4 + fbm(rng, 2, 3) * 1.5) * np.pi * 2) * 0.5 + 0.5
    return shade(base, 1 - 0.03 * sweep + grain(rng, 0.025))


def steel(rng):
    """Brushed stainless steel: fine horizontal scratches over a soft light falloff."""
    lines = 0.5 * rng.random((N, 1)).astype(np.float32) + 0.5 * noise(rng, 6, N // 2)  # scratches drift along their length
    fine = Image.fromarray((rng.random((N, N)) * 255).astype(np.uint8)).resize((N // 32, N), Image.BOX).resize((N, N), Image.BILINEAR)
    fine = np.asarray(fine, np.float32) / 255
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32) / N
    light = 0.82 + 0.22 * np.exp(-((xx * 0.7 + yy * 0.3 - 0.55) ** 2) / 0.08)
    v = (150 + 40 * lines + 30 * fine) * light
    tint = np.stack([v * 0.985, v * 0.995, v * 1.015], -1)
    return tint


def tile(rng):
    """Glazed ceramic tile, 200 × 200 mm, four across, with grout joints and a soft glaze highlight."""
    img = mix(rgb("#d8d6d0"), rgb("#c4c1ba"), fbm(rng, 12, 3))
    img = shade(img, 1 + grain(rng, 0.08))
    n, joint = 4, 7
    size = N / n
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    glaze = fbm(rng, 6, 4)
    for r in range(n):
        for c in range(n):
            x0, y0 = int(c * size + joint / 2), int(r * size + joint / 2)
            x1, y1 = int((c + 1) * size - joint / 2), int((r + 1) * size - joint / 2)
            base = rgb("#6f9fcf") * rng.uniform(0.95, 1.04)
            u, v = (xx[y0:y1, x0:x1] - x0) / (x1 - x0), (yy[y0:y1, x0:x1] - y0) / (y1 - y0)
            hi = np.exp(-(((u - 0.25) ** 2) + ((v - 0.22) ** 2)) / 0.03) * 0.22
            edge = np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v))
            bevel = np.clip(edge * 25, 0.75, 1)  # glaze thins at the rounded edge
            t = glaze[y0:y1, x0:x1]
            col = base * (0.95 + 0.07 * t)[..., None] * bevel[..., None]
            img[y0:y1, x0:x1] = mix(col, np.array([255, 255, 255], np.float32), hi)
    return img


def cork(rng):
    """Cork: packed granules in tan and brown."""
    base = mix(rgb("#b88d5e"), rgb("#8d6440"), fbm(rng, 30, 3))
    pil = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(pil)
    tones = ["#c99a68", "#a97a4c", "#8a5e38", "#d4ab7c", "#6f4a2b", "#b98b5a"]
    for _ in range(9000):
        x, y = rng.uniform(0, N), rng.uniform(0, N)
        r = rng.uniform(1.5, 5.5)
        k = int(rng.integers(4, 7))
        ang = np.sort(rng.uniform(0, 2 * np.pi, k))
        pts = [(x + np.cos(a) * r * rng.uniform(0.5, 1), y + np.sin(a) * r * rng.uniform(0.5, 1)) for a in ang]
        c = rgb(tones[int(rng.integers(len(tones)))]) * rng.uniform(0.9, 1.1)
        d.polygon(pts, fill=tuple(int(v) for v in np.clip(c, 0, 255)))
    for _ in range(500):  # dark voids between granules
        x, y, r = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(0.8, 2.2)
        d.ellipse((x - r, y - r, x + r, y + r), fill=(58, 38, 22))
    img = np.asarray(pil.filter(ImageFilter.GaussianBlur(0.5)), np.float32)
    return shade(img, 1 + grain(rng, 0.06))


def limestone(rng):
    """Honed limestone: cream ground, faint bedding, shell fragments and dark specks."""
    bed = fbm(rng, 3, 5, stretch=4)  # bedding runs horizontally
    base = mix(rgb("#e4d9c3"), rgb("#cbbd9f"), 0.6 * fbm(rng, 4, 6) + 0.4 * bed)
    pil = Image.fromarray(np.clip(shade(base, 1 + grain(rng, 0.05)), 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(pil)
    for _ in range(260):  # shell fragments
        x, y = rng.uniform(0, N), rng.uniform(0, N)
        r, a = rng.uniform(2, 7), rng.uniform(0, np.pi)
        d.arc((x - r, y - r, x + r, y + r), np.degrees(a), np.degrees(a) + rng.uniform(60, 160), fill=(176, 160, 130), width=1)
    for _ in range(900):
        x, y, r = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(0.5, 1.6)
        g = int(rng.uniform(120, 170))
        d.ellipse((x - r, y - r, x + r, y + r), fill=(g, int(g * 0.93), int(g * 0.8)))
    return np.asarray(pil.filter(ImageFilter.GaussianBlur(0.5)), np.float32)


def marble(rng):
    """Carrara marble: white-grey ground with branching grey veins."""
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32) / N
    base = mix(rgb("#f4f3f0"), rgb("#dcdcdc"), fbm(rng, 3, 6))
    veins = np.zeros((N, N), np.float32)
    for freq, amp, width in ((0.9, 0.9, 0.006), (1.7, 0.7, 0.003), (2.9, 0.55, 0.0015)):
        turb = fbm(rng, 2, 4)
        s = np.sin((xx * 0.8 + yy * 0.55) * freq * np.pi + turb * amp * np.pi * 2)
        veins = np.maximum(veins, np.exp(-(s ** 2) / width) * rng.uniform(0.5, 0.85))
    cloud = np.clip((fbm(rng, 3, 5) - 0.45) * 1.6, 0, 1)  # broad grey drifts
    veins = np.maximum(veins * (0.35 + 0.65 * fbm(rng, 3, 4)), cloud * 0.25)
    veins = np.asarray(Image.fromarray((veins * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2)), np.float32) / 255
    img = mix(base, rgb("#8a8d92"), veins * 0.75)
    return shade(img, 1 + grain(rng, 0.02))


def glass(rng):
    """Clear float glass: a pale green-blue tint, seen edge-on darker, with soft sky reflections."""
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32) / N
    base = mix(rgb("#dceeee"), rgb("#9fc6c9"), np.clip(0.25 + 0.6 * yy - 0.2 * xx + 0.12 * fbm(rng, 2, 3), 0, 1))
    d = xx + yy
    streaks = np.zeros((N, N), np.float32)
    for c, w, s in ((0.55, 0.11, 0.55), (0.78, 0.035, 0.7), (1.35, 0.07, 0.4), (1.5, 0.02, 0.6)):
        streaks += np.exp(-((d - c) ** 2) / (2 * w * w)) * s
    img = mix(base, np.array([255, 255, 255], np.float32), np.clip(streaks, 0, 0.85))
    edge = np.minimum(np.minimum(xx, 1 - xx), np.minimum(yy, 1 - yy))
    rim = np.clip(1 - edge * 60, 0, 1)  # the green edge of the pane
    img = mix(img, rgb("#5f9a92"), rim * 0.7)
    return img


def slate(rng):
    """Natural cleft slate: blue-black with layered cleavage and faint rust spots."""
    cleave = fbm(rng, 2, 5, stretch=3)
    steps = np.floor(cleave * 7) / 7  # flat cleft plateaus
    edge = np.clip(1 - np.abs(cleave * 7 - np.round(cleave * 7)) * 12, 0, 1)  # light on the step edges
    base = mix(rgb("#4f565f"), rgb("#2f343a"), 0.6 * steps + 0.4 * fbm(rng, 8, 5))
    img = mix(base, rgb("#727a84"), edge * 0.2)
    spots = fbm(rng, 6, 4)
    img = mix(img, rgb("#6b5848"), np.clip((spots - 0.8) * 2.5, 0, 0.35))
    return shade(img, 1 + grain(rng, 0.07))


TEXTURES = {
    "oak": oak, "concrete": concrete, "terrazzo": terrazzo, "brick": brick, "lime-plaster": plaster, "brushed-steel": steel,
    "ceramic-tile": tile, "cork": cork, "limestone": limestone, "marble": marble, "glass": glass, "slate": slate,
}

if __name__ == "__main__":
    for i, (name, fn) in enumerate(TEXTURES.items()):
        save(name, fn(np.random.default_rng(1000 + i)))

"""Render the material textures used by the Material board plug-in.

Every texture is drawn here from noise and simple geometry, so the images are
our own work and ship under the project's licence: no third-party photos, no
attribution to carry. Output goes to public/textures/<id>.webp, 768 px square.
Each texture is fixed by its seed, so re-running gives the same files.

Run with: python3 scripts/make-textures.py   It draws the textures that are
missing (--all redraws every one, or name the ids to redraw) and writes
src/lib/board/materialLibrary.ts from CATALOGUE at the end of this file, with
each texture's average colour for tags. Needs numpy and Pillow.
"""
import sys
import zlib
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
    return img * (f[..., None] if np.ndim(f) else f)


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


# ---------------------------------------------------------------- building blocks for the wider library
#
# The library's other materials are drawn by a few families below, each set by colours and sizes in CATALOGUE.

WHITE = np.array([255, 255, 255], np.float32)
BLACK = np.array([0, 0, 0], np.float32)


def blur(img, r):
    return np.asarray(Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), np.float32)


def to_pil(img):
    return Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))


def coords():
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    return yy, xx


def voronoi(rng, n, jitter_pts=None):
    """Cells around n random points: each pixel's cell, and how far it is from the cell's edge (in pixels)."""
    pts = jitter_pts if jitter_pts is not None else rng.uniform(-20, N + 20, (n, 2)).astype(np.float32)
    yy, xx = coords()
    d1 = np.full((N, N), 1e9, np.float32)
    d2 = np.full((N, N), 1e9, np.float32)
    lab = np.zeros((N, N), np.int32)
    for i, (px, py) in enumerate(pts):
        d = np.sqrt((xx - px) ** 2 + (yy - py) ** 2)
        closer = d < d1
        d2 = np.where(closer, d1, np.minimum(d2, d))
        lab = np.where(closer, i, lab)
        d1 = np.where(closer, d, d1)
    return lab, (d2 - d1) / 2, d1


def cloudy(rng, c1, c2, scale=3, octaves=6, grain_s=0.03, power=1.0):
    """Soft clouding between two colours: plaster, microcement, screed, resin."""
    return shade(mix(rgb(c1), rgb(c2), fbm(rng, scale, octaves) ** power), 1 + grain(rng, grain_s))


def paint(rng, color, sheen=0.0):
    """A painted wall: one colour with a fine roller stipple."""
    stip = fbm(rng, 64, 2)
    f = 0.975 + 0.04 * stip + 0.025 * (fbm(rng, 2, 3) - 0.5) + grain(rng, 0.018)
    img = np.broadcast_to(rgb(color), (N, N, 3)) * f[..., None]
    if sheen:
        yy, xx = coords()
        img = mix(img, WHITE, sheen * np.exp(-(((xx / N - 0.3) ** 2) + ((yy / N - 0.25) ** 2)) / 0.1))
    return img


def speckled(rng, ground, chips, sizes=((6, 500), (3, 2500), (1.5, 8000)), cloud=4, soft=0.5, grain_s=0.04, round_=False):
    """A ground scattered with chips of other colours: granite, quartz, terrazzo, speckled lino, asphalt, recycled plastic."""
    g = ground if isinstance(ground, (tuple, list)) else (ground, ground)
    base = mix(rgb(g[0]), rgb(g[1]), fbm(rng, cloud, 5))
    pil = to_pil(shade(base, 1 + grain(rng, grain_s)))
    d = ImageDraw.Draw(pil)
    cols = [rgb(c) for c in chips]
    for size, count in sizes:
        for _ in range(int(count)):
            cx, cy = rng.uniform(-size, N + size), rng.uniform(-size, N + size)
            r = size * rng.uniform(0.5, 1.2)
            c = tuple(int(v) for v in np.clip(cols[int(rng.integers(len(cols)))] * rng.uniform(0.9, 1.1), 0, 255))
            if round_:
                d.ellipse((cx - r, cy - r * rng.uniform(0.7, 1), cx + r, cy + r), fill=c)
            else:
                k = int(rng.integers(4, 8))
                ang = np.sort(rng.uniform(0, 2 * np.pi, k))
                d.polygon([(cx + np.cos(a) * r * rng.uniform(0.5, 1), cy + np.sin(a) * r * rng.uniform(0.5, 1)) for a in ang], fill=c)
    img = np.asarray(pil.filter(ImageFilter.GaussianBlur(soft)), np.float32)
    return shade(img, 1 + grain(rng, 0.02))


def veined(rng, ground, vein, gold=None, strength=0.75, angle=0.55, freqs=((0.9, 0.9, 0.006), (1.7, 0.7, 0.003), (2.9, 0.55, 0.0015)),
           cloud_amt=0.25, cloud_col=None, warp=1.0):
    """Marble and onyx: a clouded ground with branching veins (and an optional second, warmer vein colour)."""
    yy, xx = coords()
    yy, xx = yy / N, xx / N
    base = mix(rgb(ground[0]), rgb(ground[1]), fbm(rng, 3, 6))
    veins = np.zeros((N, N), np.float32)
    for freq, amp, width in freqs:
        turb = fbm(rng, 2, 4)
        s = np.sin((xx * 0.8 + yy * angle) * freq * np.pi + turb * amp * warp * np.pi * 2)
        veins = np.maximum(veins, np.exp(-(s ** 2) / width) * rng.uniform(0.5, 0.85))
    cloud = np.clip((fbm(rng, 3, 5) - 0.45) * 1.6, 0, 1)
    veins = np.maximum(veins * (0.35 + 0.65 * fbm(rng, 3, 4)), cloud * cloud_amt)
    veins = np.asarray(Image.fromarray((veins * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2)), np.float32) / 255
    img = mix(base, rgb(vein), veins * strength)
    if gold:
        turb = fbm(rng, 2, 4)
        s = np.sin((xx * 0.6 - yy * 0.9) * 1.3 * np.pi + turb * 2.2 * np.pi)
        g = np.exp(-(s ** 2) / 0.004) * (0.3 + 0.7 * fbm(rng, 3, 4))
        img = mix(img, rgb(gold), blur(np.repeat(g[..., None], 3, -1) * 255, 1.0)[..., 0] / 255 * 0.7)
    return shade(img, 1 + grain(rng, 0.02))


def banded(rng, c1, c2, bands=7, wobble=0.15, pits=0, pit_col="#8f8170", stretch=5, grain_s=0.04, accent=None):
    """Bedded stone and earth: horizontal strata, softly wavy. Travertine (with pits), sandstone, rammed earth, onyx."""
    yy, xx = coords()
    warp = fbm(rng, 2, 4) * wobble
    t = yy / N + warp
    layer = np.sin(t * bands * np.pi * 2 + fbm(rng, 3, 4, stretch=stretch) * 2) * 0.5 + 0.5
    v = 0.55 * layer + 0.45 * fbm(rng, 4, 5, stretch=stretch)
    img = mix(rgb(c1), rgb(c2), v)
    if accent:
        img = mix(img, rgb(accent), np.clip((fbm(rng, 3, 4, stretch=stretch) - 0.62) * 3, 0, 0.6))
    pil = to_pil(shade(img, 1 + grain(rng, grain_s)))
    d = ImageDraw.Draw(pil)
    pc = rgb(pit_col)
    for _ in range(int(pits)):
        x, y = rng.uniform(0, N), rng.uniform(0, N)
        w, h = rng.uniform(3, 22), rng.uniform(1.2, 4)
        c = tuple(int(v) for v in pc * rng.uniform(0.85, 1.1))
        d.ellipse((x - w, y - h, x + w, y + h), fill=c)
    return np.asarray(pil.filter(ImageFilter.GaussianBlur(0.6)), np.float32)


# ---- units: bricks, blocks, tiles, setts, slabs, laid in a pattern with joints between them

def running(w, h, joint, offset=0.5, x0=0.0):
    """Courses of w × h units, each course shifted by offset of a unit."""
    polys = []
    rows = int(N / h) + 2
    for r in range(-1, rows):
        y = r * h
        off = (r * offset % 1) * w + x0
        x = -w + off
        while x < N + w:
            polys.append([(x, y), (x + w - joint, y), (x + w - joint, y + h - joint), (x, y + h - joint)])
            x += w
    return polys


def courses(pattern, h, joint):
    """Courses that repeat a list of unit lengths per course (Flemish, English bond): pattern[row % len] = (start offset, [lengths])."""
    polys = []
    for r in range(-1, int(N / h) + 2):
        off, lens = pattern[r % len(pattern)]
        y, x, i = r * h, -off, 0
        while x < N + 200:
            w = lens[i % len(lens)]
            polys.append([(x, y), (x + w - joint, y), (x + w - joint, y + h - joint), (x, y + h - joint)])
            x += w
            i += 1
    return polys


def herring(L, W, joint):
    """90° herringbone: pairs of an L × W board and a W × L board stepping diagonally."""
    polys = []
    span = int(2 * N / W) + 8
    for s in range(-span, span):
        ox, oy = s * L, -s * L
        for t in range(-span, span):
            x, y = ox + t * W, oy + t * W
            if -2 * L < x < N + L and -2 * L < y < N + L:
                polys.append([(x, y), (x + L - joint, y), (x + L - joint, y + W - joint), (x, y + W - joint)])
                y2 = y + W
                polys.append([(x, y2), (x + W - joint, y2), (x + W - joint, y2 + L - joint), (x, y2 + L - joint)])
    return polys


def hexes(r, joint):
    polys = []
    w, h = np.sqrt(3) * r, 1.5 * r
    for row in range(-1, int(N / h) + 2):
        for col in range(-1, int(N / w) + 2):
            cx = col * w + (w / 2 if row % 2 else 0)
            cy = row * h
            rr = r - joint / 2
            polys.append([(cx + rr * np.cos(np.pi / 6 + k * np.pi / 3), cy + rr * np.sin(np.pi / 6 + k * np.pi / 3)) for k in range(6)])
    return polys


def basket(size, strips, joint):
    """Basket-weave parquet: squares of parallel strips, turned 90° from square to square."""
    polys = []
    sw = size / strips
    for r in range(-1, int(N / size) + 2):
        for c in range(-1, int(N / size) + 2):
            x0, y0 = c * size, r * size
            for k in range(strips):
                if (r + c) % 2:
                    x, y = x0 + k * sw, y0
                    polys.append([(x, y), (x + sw - joint, y), (x + sw - joint, y + size - joint), (x, y + size - joint)])
                else:
                    x, y = x0, y0 + k * sw
                    polys.append([(x, y), (x + size - joint, y), (x + size - joint, y + sw - joint), (x, y + sw - joint)])
    return polys


def units(rng, polys, mortar, tones, joint=0, tex=0.3, tex_scale=24, grain_s=0.1, soft=0.7, gloss=0.0, bevel=0.0, scorch=0.0,
          vary=(0.9, 1.08), round_=0.0, face=None, mortar_scale=10):
    """Fills each unit with one of tones (varied a little), textured; the space between units shows the joint colour."""
    lab_img = Image.new("I", (N, N), 0)
    d = ImageDraw.Draw(lab_img)
    for i, p in enumerate(polys):
        d.polygon([(float(x), float(y)) for x, y in p], fill=i + 1)
    lab = np.asarray(lab_img, np.int32)
    m = mortar if isinstance(mortar, (tuple, list)) else (mortar, mortar)
    img = shade(mix(rgb(m[0]), rgb(m[1]), fbm(rng, mortar_scale, 3)), 1 + grain(rng, 0.12))
    n = len(polys) + 1
    cols = np.array([rgb(tones[int(rng.integers(len(tones)))]) * rng.uniform(*vary) for _ in range(n)], np.float32)
    # each unit's box, to shade it from its own edges and corner
    xs = np.array([[min(p[i][0] for i in range(len(p))), max(p[i][0] for i in range(len(p)))] for p in polys] or [[0, 1]], np.float32)
    ys = np.array([[min(p[i][1] for i in range(len(p))), max(p[i][1] for i in range(len(p)))] for p in polys] or [[0, 1]], np.float32)
    x0 = np.concatenate([[0], xs[:, 0]]); x1 = np.concatenate([[1], xs[:, 1]])
    y0 = np.concatenate([[0], ys[:, 0]]); y1 = np.concatenate([[1], ys[:, 1]])
    yy, xx = coords()
    u = np.clip((xx - x0[lab]) / np.maximum(1, x1[lab] - x0[lab]), 0, 1)
    v = np.clip((yy - y0[lab]) / np.maximum(1, y1[lab] - y0[lab]), 0, 1)
    f = 1 - tex / 2 + tex * fbm(rng, tex_scale, 4) + grain(rng, grain_s)
    if face is not None:
        f = f * face
    if scorch:
        dirn = rng.random(n) < 0.5
        sc = rng.random(n) < scorch
        g = np.where(dirn[lab], u, 1 - u)
        f = f * np.where(sc[lab], 0.78 + 0.22 * g, 1)
    edge = np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v))
    if bevel:
        f = f * np.clip(edge * bevel, 0.72, 1)
    if round_:  # cobbles and setts: domed, lit from the top left
        f = f * (0.75 + 0.35 * np.clip(1 - ((u - 0.4) ** 2 + (v - 0.38) ** 2) * 2.2, 0, 1) ** round_)
    unit = cols[lab] * f[..., None]
    if gloss:
        hi = np.exp(-(((u - 0.25) ** 2) + ((v - 0.22) ** 2)) / 0.03) * gloss
        unit = mix(unit, WHITE, hi)
    out = np.where((lab > 0)[..., None], unit, img)
    return blur(out, soft) if soft else out


# ---- wood

def wood_tex(rng, w, h, light, dark, rings=(0.12, 0.2), streaks=0.35, pores=0.985, contrast=0.18, knots=0, figure=0.6):
    """A piece of timber, grain running along its length (x)."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    warp = fbm(rng, 3, 4, w, h) * 9
    ring = np.sin(yy * rng.uniform(*rings) + warp * figure + rng.uniform(0, 6)) * 0.5 + 0.5
    streak = noise(rng, 2, max(2, h // 2), w, h)
    pr = (rng.random((h, w)) > pores).astype(np.float32)
    t = 0.3 + contrast * ring ** 4 + streaks * streak + rng.uniform(-0.12, 0.12)
    for _ in range(knots):
        kx, ky, kr = rng.uniform(0, w), rng.uniform(0, h), rng.uniform(4, 12)
        dd = np.sqrt(((xx - kx) / 2.2) ** 2 + (yy - ky) ** 2)
        t = t + 0.45 * np.exp(-(dd / kr) ** 2) + 0.15 * (np.sin(dd * 0.8) * 0.5 + 0.5) * np.exp(-(dd / (kr * 2.5)) ** 2)
    board = mix(rgb(light), rgb(dark), t)
    return shade(board, 1 - 0.25 * pr + grain(rng, 0.06, w, h))


def boards(rng, light, dark, rows=6, joints=1, seam=0.55, gap=2, gap_col=None, vertical=False, sheen=0.12, **kw):
    """Planks: rows of boards with staggered end joints; vertical for cladding."""
    img = np.zeros((N, N, 3), np.float32)
    bh = N // rows
    for r in range(rows):
        y0, y1 = r * bh, (r + 1) * bh if r < rows - 1 else N
        cuts = sorted(int(rng.uniform(0.1, 0.9) * N) for _ in range(joints))
        xs = [0] + cuts + [N]
        for x0, x1 in zip(xs, xs[1:]):
            if x1 - x0 > 2:
                img[y0:y1, x0:x1] = wood_tex(rng, x1 - x0, y1 - y0, light, dark, **kw)
            img[y0:y1, max(0, x0 - 1): x0 + 1] *= seam + 0.05
        if gap_col:
            img[y0: y0 + gap] = rgb(gap_col)
        else:
            img[y0: y0 + gap] *= seam
    img = shade(img, 1 - sheen / 2 + sheen * fbm(rng, 2, 3))
    return np.ascontiguousarray(np.rot90(img)) if vertical else img


def wood_units(rng, polys, light, dark, joint="#3b2a1a", **kw):
    """Parquet: each board its own piece of timber, grain along its long side."""
    lab_img = Image.new("I", (N, N), 0)
    d = ImageDraw.Draw(lab_img)
    for i, p in enumerate(polys):
        d.polygon([(float(x), float(y)) for x, y in p], fill=i + 1)
    lab = np.asarray(lab_img, np.int32)
    h_tex = wood_tex(rng, N, N, light, dark, **kw)
    v_tex = np.ascontiguousarray(np.rot90(wood_tex(rng, N, N, light, dark, **kw)))
    out = np.broadcast_to(rgb(joint), (N, N, 3)).copy()
    tone = np.array([rng.uniform(0.88, 1.1) for _ in range(len(polys) + 1)], np.float32)
    horiz = np.array([True] + [(max(p[i][0] for i in range(4)) - min(p[i][0] for i in range(4))) >= (max(p[i][1] for i in range(4)) - min(p[i][1] for i in range(4))) for p in polys])
    # shift each board's grain so neighbours don't line up
    shift = (rng.random(len(polys) + 1) * N).astype(np.int32)
    yy, xx = coords()
    yi, xi = yy.astype(np.int32), xx.astype(np.int32)
    hsamp = h_tex[(yi + shift[lab]) % N, xi]
    vsamp = v_tex[yi, (xi + shift[lab]) % N]
    wood = np.where(horiz[lab][..., None], hsamp, vsamp) * tone[lab][..., None]
    out = np.where((lab > 0)[..., None], wood, out)
    return blur(out, 0.5)


def charred(rng):
    """Charred timber (shou sugi ban): black boards with a crackled alligator skin and a silvery sheen."""
    lab, edge, _ = voronoi(rng, 260, rng.uniform(-20, N + 20, (260, 2)).astype(np.float32) * np.array([1, 1], np.float32))
    base = mix(rgb("#262321"), rgb("#121110"), fbm(rng, 6, 4))
    crack = np.clip(1 - edge / 2.5, 0, 1)
    tops = 0.9 + 0.3 * (np.sin(lab * 1.7) * 0.5 + 0.5)
    img = shade(base, tops) * (1 - 0.6 * crack)[..., None]
    img = mix(img, rgb("#5a5550"), np.clip((fbm(rng, 4, 4) - 0.6) * 1.5, 0, 0.35) * (1 - crack))
    img = boards_overlay(img, 5, "#050505")
    return shade(img, 1 + grain(rng, 0.08))


def boards_overlay(img, cols, col, gap=4):
    img = img.copy()
    for c in range(1, cols):
        x = int(c * N / cols)
        img[:, x - gap // 2: x + gap // 2] = rgb(col)
    return img


def osb(rng):
    """Oriented strand board: long flakes of pale wood, mostly along one direction, pressed flat."""
    base = rgb("#c9a36b")
    pil = to_pil(np.broadcast_to(base, (N, N, 3)))
    d = ImageDraw.Draw(pil)
    tones = ["#d8b47a", "#c09356", "#a97c42", "#e0c08d", "#b88a4f", "#9c6f3a"]
    for _ in range(2200):
        x, y = rng.uniform(-40, N + 40), rng.uniform(-40, N + 40)
        L, W = rng.uniform(25, 80), rng.uniform(7, 20)
        a = rng.normal(0, 0.35)
        c, s = np.cos(a), np.sin(a)
        pts = [(x + c * dx - s * dy, y + s * dx + c * dy) for dx, dy in ((-L, -W), (L, -W * rng.uniform(0.6, 1)), (L, W), (-L, W * rng.uniform(0.6, 1)))]
        col = rgb(tones[int(rng.integers(len(tones)))]) * rng.uniform(0.92, 1.08)
        d.polygon(pts, fill=tuple(int(v) for v in np.clip(col, 0, 255)), outline=(120, 88, 50))
    img = np.asarray(pil.filter(ImageFilter.GaussianBlur(0.6)), np.float32)
    img = shade(img, 0.92 + 0.12 * fbm(rng, 40, 3, stretch=3))
    return shade(img, 1 + grain(rng, 0.06))


def wood_wool(rng, ground="#b89a6c", strands=("#d2b787", "#a68658", "#c4a676", "#8e7049")):
    """Wood-wool acoustic panel: a mat of thin curling wood strands bound in cement."""
    pil = to_pil(np.broadcast_to(rgb(ground) * 0.55, (N, N, 3)))
    d = ImageDraw.Draw(pil)
    cols = [rgb(c) for c in strands]
    for _ in range(5200):
        x, y = rng.uniform(-30, N + 30), rng.uniform(-30, N + 30)
        a, L = rng.uniform(0, np.pi * 2), rng.uniform(20, 60)
        curl = rng.uniform(-0.08, 0.08)
        pts = []
        for k in range(8):
            pts.append((x, y))
            a += curl * 6
            x += np.cos(a) * L / 8
            y += np.sin(a) * L / 8
        c = tuple(int(v) for v in np.clip(cols[int(rng.integers(len(cols)))] * rng.uniform(0.85, 1.12), 0, 255))
        d.line(pts, fill=c, width=int(rng.integers(2, 4)))
    img = np.asarray(pil.filter(ImageFilter.GaussianBlur(0.5)), np.float32)
    return shade(img, 0.9 + 0.15 * fbm(rng, 3, 3))


def strands(rng, ground, cols, count=6000, length=(20, 60), width=(1, 3), angle=None, spread=0.25, curl=0.02):
    """Many thin strokes: grass, thatch, wood wool, bark, straw."""
    pil = to_pil(np.broadcast_to(rgb(ground), (N, N, 3)))
    d = ImageDraw.Draw(pil)
    cs = [rgb(c) for c in cols]
    for _ in range(int(count)):
        x, y = rng.uniform(-40, N + 40), rng.uniform(-40, N + 40)
        a = rng.uniform(0, np.pi * 2) if angle is None else angle + rng.normal(0, spread)
        L = rng.uniform(*length)
        pts = []
        for k in range(6):
            pts.append((x, y))
            a += rng.normal(0, curl)
            x += np.cos(a) * L / 6
            y += np.sin(a) * L / 6
        c = tuple(int(v) for v in np.clip(cs[int(rng.integers(len(cs)))] * rng.uniform(0.85, 1.12), 0, 255))
        d.line(pts, fill=c, width=int(rng.integers(width[0], width[1] + 1)))
    img = np.asarray(pil.filter(ImageFilter.GaussianBlur(0.5)), np.float32)
    return shade(img, 0.88 + 0.2 * fbm(rng, 3, 3))


# ---- metal

def brushed(rng, color, light_amt=0.22, direction="h"):
    """Brushed or satin metal in any colour: fine scratches along one direction and a soft light falloff."""
    lines = 0.5 * rng.random((N, 1)).astype(np.float32) + 0.5 * noise(rng, 6, N // 2)
    fineimg = Image.fromarray((rng.random((N, N)) * 255).astype(np.uint8)).resize((N // 32, N), Image.BOX).resize((N, N), Image.BILINEAR)
    fineimg = np.asarray(fineimg, np.float32) / 255
    yy, xx = coords()
    yy, xx = yy / N, xx / N
    light = 1 - light_amt / 2 + light_amt * np.exp(-((xx * 0.7 + yy * 0.3 - 0.55) ** 2) / 0.08)
    f = (0.8 + 0.18 * lines + 0.14 * fineimg) * light
    img = np.broadcast_to(rgb(color), (N, N, 3)) * f[..., None]
    return np.ascontiguousarray(np.rot90(img)) if direction == "v" else img


def polished(rng, color, reflect=0.35):
    """Polished metal or mirror: smooth colour with broad soft reflections."""
    yy, xx = coords()
    d = (xx + yy * 0.6) / N
    refl = np.zeros((N, N), np.float32)
    for c, w, s in ((0.35, 0.12, 0.6), (0.7, 0.05, 0.9), (1.1, 0.15, 0.5), (1.3, 0.03, 0.8)):
        refl += np.exp(-((d - c) ** 2) / (2 * w * w)) * s
    base = np.broadcast_to(rgb(color), (N, N, 3)) * (0.78 + 0.1 * fbm(rng, 2, 3))[..., None]
    return mix(base, WHITE, np.clip(refl * reflect, 0, 0.85))


def patina(rng, base, patches, amount=0.6, scale=4, spots=0):
    """Weathered metal: a base with clouded patches of another colour (Corten rust, zinc bloom, verdigris, old brass)."""
    img = mix(rgb(base[0]), rgb(base[1]), fbm(rng, scale, 6))
    for col, a, sc in patches:
        t = np.clip((fbm(rng, sc, 6) - (1 - a)) * 3, 0, 1)
        img = mix(img, rgb(col), t * amount)
    if spots:
        pil = to_pil(img)
        d = ImageDraw.Draw(pil)
        for _ in range(int(spots)):
            x, y, r = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(0.6, 2.4)
            c = img[int(np.clip(y, 0, N - 1)), int(np.clip(x, 0, N - 1))] * rng.uniform(0.6, 0.85)
            d.ellipse((x - r, y - r, x + r, y + r), fill=tuple(int(v) for v in c))
        img = np.asarray(pil.filter(ImageFilter.GaussianBlur(0.4)), np.float32)
    return shade(img, 1 + grain(rng, 0.07))


def spangle(rng, color="#b9bec4"):
    """Hot-dip galvanised steel: large crystalline spangles, each its own grey."""
    lab, edge, _ = voronoi(rng, 160)
    tone = rng.uniform(0.82, 1.12, 160).astype(np.float32)
    yy, xx = coords()
    ang = rng.uniform(0, np.pi, 160).astype(np.float32)
    streak = np.sin((xx * np.cos(ang[lab]) + yy * np.sin(ang[lab])) * 0.35) * 0.03
    f = tone[lab] + streak - 0.08 * np.clip(1 - edge / 1.5, 0, 1)
    return shade(np.broadcast_to(rgb(color), (N, N, 3)), f + grain(rng, 0.04))


def profile(rng, base_img, period, kind="sine", vertical=True, depth=0.25, seam_w=0.08):
    """Light and shade across a profiled sheet: corrugated, trapezoidal, standing seam, fluted or reeded."""
    yy, xx = coords()
    p = (xx if vertical else yy) % period / period
    if kind == "sine":
        f = 1 + depth * np.sin(p * 2 * np.pi)
    elif kind == "trapezoid":
        f = np.where(p < 0.3, 1 + depth * 0.4, np.where(p < 0.4, 1 - depth, np.where(p < 0.9, 1, 1 + depth)))
    elif kind == "seam":
        f = np.where(p < seam_w, 1 + depth * (1 - p / seam_w * 2), 1 - 0.04 * p)
    elif kind == "flute":
        f = 1 + depth * (np.cos(p * 2 * np.pi) * 0.5 - 0.2 + 0.6 * np.exp(-((p - 0.3) ** 2) / 0.01))
    elif kind == "slat":
        f = np.where(p < seam_w, 0.25, 1 + depth * (0.5 - np.abs(p - 0.55)))
    else:
        f = np.ones_like(p)
    return blur(shade(base_img, f), 0.6)


def perforated(rng, sheet, hole_col="#1d1f22", pitch=26, r=8, stagger=True, square=False):
    pil = to_pil(sheet)
    d = ImageDraw.Draw(pil)
    for row in range(-1, int(N / pitch) + 2):
        for col in range(-1, int(N / pitch) + 2):
            cx = col * pitch + (pitch / 2 if stagger and row % 2 else 0)
            cy = row * pitch * (0.866 if stagger else 1)
            if square:
                d.rectangle((cx - r, cy - r, cx + r, cy + r), fill=hole_col)
            else:
                d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=hole_col)
                d.arc((cx - r, cy - r, cx + r, cy + r), 200, 340, fill=(235, 235, 235), width=1)
    return np.asarray(pil.filter(ImageFilter.GaussianBlur(0.6)), np.float32)


def expanded(rng, color, bg="#1b1c1e", pitch=(64, 30), strand=7):
    """Expanded metal mesh: diamond openings in a stretched sheet."""
    pil = to_pil(np.broadcast_to(rgb(bg), (N, N, 3)))
    d = ImageDraw.Draw(pil)
    w, h = pitch
    c = rgb(color)
    for row in range(-1, int(N / h) * 2 + 3):
        for col in range(-1, int(N / w) + 2):
            cx = col * w + (w / 2 if row % 2 else 0)
            cy = row * h / 2
            pts = [(cx, cy - h / 2), (cx + w / 2, cy), (cx, cy + h / 2), (cx - w / 2, cy)]
            d.line(pts[:2], fill=tuple(int(v) for v in c * 1.1), width=strand)
            d.line(pts[1:3], fill=tuple(int(v) for v in c * 0.8), width=strand)
    img = np.asarray(pil.filter(ImageFilter.GaussianBlur(0.7)), np.float32)
    return shade(img, 1 + grain(rng, 0.05))


def tread(rng, color="#a7abb0"):
    """Chequer plate: raised bars in a diamond pattern over brushed aluminium."""
    img = brushed(rng, color, light_amt=0.15)
    pil = to_pil(img)
    d = ImageDraw.Draw(pil)
    pitch = 48
    for row in range(-1, int(N / pitch) + 2):
        for col in range(-1, int(N / pitch) + 2):
            cx, cy = col * pitch, row * pitch
            a = np.pi / 4 if (row + col) % 2 else -np.pi / 4
            L, W = 17, 4.5
            c, s = np.cos(a), np.sin(a)
            pts = [(cx + c * dx - s * dy, cy + s * dx + c * dy) for dx, dy in ((-L, -W), (L, -W), (L, W), (-L, W))]
            d.polygon([(x + 2, y + 2) for x, y in pts], fill=(80, 82, 86))
            d.polygon(pts, fill=tuple(int(v) for v in np.clip(rgb(color) * 1.18, 0, 255)))
    return np.asarray(pil.filter(ImageFilter.GaussianBlur(0.6)), np.float32)


# ---- glass

def glass_tint(rng, c1, c2, edge="#5f9a92", streak=0.7, frost=0.0):
    yy, xx = coords()
    yy, xx = yy / N, xx / N
    base = mix(rgb(c1), rgb(c2), np.clip(0.25 + 0.6 * yy - 0.2 * xx + 0.12 * fbm(rng, 2, 3), 0, 1))
    d = xx + yy
    streaks = np.zeros((N, N), np.float32)
    for c, w, s in ((0.55, 0.11, 0.55), (0.78, 0.035, 0.7), (1.35, 0.07, 0.4), (1.5, 0.02, 0.6)):
        streaks += np.exp(-((d - c) ** 2) / (2 * w * w)) * s
    img = mix(base, WHITE, np.clip(streaks * streak, 0, 0.85))
    if frost:
        img = mix(img, WHITE, frost * (0.85 + 0.15 * fbm(rng, 3, 4)))
        img = shade(img, 1 + grain(rng, 0.04))
    rim = np.clip(1 - np.minimum(np.minimum(xx, 1 - xx), np.minimum(yy, 1 - yy)) * 60, 0, 1)
    return mix(img, rgb(edge), rim * 0.7)


def glass_block(rng):
    polys = running(N / 4, N / 4, 10, offset=0)
    sq = units(rng, polys, ("#d8d8d2", "#c9c8c0"), ["#cfe3e4"], joint=10, tex=0.05, grain_s=0.02, soft=0, gloss=0.25, bevel=10)
    yy, xx = coords()
    p = (xx % (N / 4)) / (N / 4)
    q = (yy % (N / 4)) / (N / 4)
    rip = 1 + 0.08 * np.sin(p * 18) * np.sin(q * 18)
    return blur(shade(sq, rip), 0.8)


# ---- textiles and soft finishes

def weave(rng, warp, weft, period=8, twill=False, slub=0.15, fuzz=0.6, relief=0.25):
    """Woven cloth: warp and weft threads crossing, plain or twill, with uneven slubby yarn."""
    yy, xx = coords()
    px, py = (xx // period).astype(np.int32), (yy // period).astype(np.int32)
    over = ((px + py) % 2 == 0) if not twill else ((px + py) % 4 < 2)
    u, v = (xx % period) / period, (yy % period) / period
    sw = np.sin(u * np.pi)  # roundness of the warp thread across its width
    sf = np.sin(v * np.pi)
    s1 = noise(rng, max(2, N // 60), N // period, N, N)  # slubs along the threads
    s2 = noise(rng, N // period, max(2, N // 60), N, N)
    wa = np.broadcast_to(rgb(warp), (N, N, 3)) * (1 - relief + relief * sw + slub * (s2 - 0.5))[..., None]
    we = np.broadcast_to(rgb(weft), (N, N, 3)) * (1 - relief + relief * sf + slub * (s1 - 0.5))[..., None]
    img = np.where(over[..., None], wa, we)
    img = shade(img, 1 + grain(rng, 0.08))
    return blur(img, fuzz)


def felt(rng, color, fibre=0.08):
    base = np.broadcast_to(rgb(color), (N, N, 3))
    f = 0.95 + fibre * (fbm(rng, 90, 2) - 0.5) + 0.06 * (fbm(rng, 4, 4) - 0.5) + grain(rng, 0.05)
    return blur(base * f[..., None], 0.5)


def loops(rng, ground, cols, r=3.2, pitch=7, jitter=1.2, ring=True):
    """Loop-pile carpet and bouclé: rows of small loops of yarn."""
    pil = to_pil(np.broadcast_to(rgb(ground), (N, N, 3)))
    d = ImageDraw.Draw(pil)
    cs = [rgb(c) for c in cols]
    for row in range(-1, int(N / pitch) + 2):
        for col in range(-1, int(N / pitch) + 2):
            x = col * pitch + (pitch / 2 if row % 2 else 0) + rng.normal(0, jitter)
            y = row * pitch + rng.normal(0, jitter)
            c = cs[int(rng.integers(len(cs)))] * rng.uniform(0.88, 1.1)
            rr = r * rng.uniform(0.85, 1.2)
            if ring:
                d.ellipse((x - rr, y - rr, x + rr, y + rr), outline=tuple(int(v) for v in np.clip(c, 0, 255)), width=2)
            else:
                d.ellipse((x - rr, y - rr, x + rr, y + rr), fill=tuple(int(v) for v in np.clip(c, 0, 255)))
                d.ellipse((x - rr * 0.5 - 0.6, y - rr * 0.5 - 0.6, x - rr * 0.1, y - rr * 0.1), fill=tuple(int(v) for v in np.clip(c * 1.15, 0, 255)))
    img = np.asarray(pil.filter(ImageFilter.GaussianBlur(0.5)), np.float32)
    return shade(img, 0.92 + 0.12 * fbm(rng, 3, 3))


def velvet(rng, color):
    """Velvet: deep colour with a crushed, directional sheen."""
    yy, xx = coords()
    sheen = fbm(rng, 2, 5, stretch=0.5)
    img = mix(rgb(color) * 0.75, np.clip(rgb(color) * 1.35, 0, 255), sheen ** 1.5)
    return shade(img, 1 + grain(rng, 0.05) + 0.04 * (fbm(rng, 60, 2) - 0.5))


def leather(rng, c1, c2):
    """Leather: a pebbled grain of small irregular cells and a soft worn sheen."""
    Nn = 1400
    lab, edge, _ = voronoi(rng, Nn)
    base = mix(rgb(c1), rgb(c2), fbm(rng, 3, 5))
    crease = np.clip(1 - edge / 1.6, 0, 1)
    img = shade(base, 1 - 0.18 * crease + grain(rng, 0.04))
    return blur(img, 0.5)


# ---- landscape

def gravel(rng, cols, n=900, ground="#5c564e", shadow=0.55):
    """Gravel, pebbles and cobbles: rounded stones packed together, each its own colour, lit from the top left."""
    lab, edge, d1 = voronoi(rng, n)
    cs = np.array([rgb(cols[int(rng.integers(len(cols)))]) * rng.uniform(0.85, 1.12) for _ in range(n)], np.float32)
    dome = np.clip(edge / 7, 0, 1) ** 0.6
    img = cs[lab] * (shadow + (1 - shadow) * dome)[..., None]
    img = shade(img, 1 + grain(rng, 0.06) + 0.1 * (fbm(rng, 40, 3) - 0.5))
    img = mix(img, rgb(ground), np.clip(1 - edge / 1.2, 0, 1) * 0.8)
    return blur(img, 0.6)


def crazy(rng, cols, joint="#8d877d", n=70):
    """Crazy paving and random stone walling: irregular flat stones with wide joints."""
    lab, edge, _ = voronoi(rng, n)
    cs = np.array([rgb(cols[int(rng.integers(len(cols)))]) * rng.uniform(0.85, 1.1) for _ in range(n)], np.float32)
    img = shade(cs[lab], 0.9 + 0.2 * fbm(rng, 12, 4) + grain(rng, 0.08))
    img = mix(img, rgb(joint) * (0.9 + 0.2 * fbm(rng, 20, 3))[..., None], np.clip(1 - (edge - 4) / 2, 0, 1))
    return blur(img, 0.6)


def sedum(rng):
    """Sedum green roof: dense rosettes in greens, reds and yellow."""
    base = cloudy(rng, "#4a5a2c", "#2f3b1c", scale=6)
    pil = to_pil(base)
    d = ImageDraw.Draw(pil)
    cols = [rgb(c) for c in ("#7d9a3a", "#93ad4a", "#a5b25a", "#6f8a35", "#b05a3a", "#c88a46", "#8e9f3f", "#d0b84a")]
    for _ in range(9000):
        x, y, r = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(2, 6)
        c = cols[int(rng.integers(len(cols)))] * rng.uniform(0.85, 1.1)
        d.ellipse((x - r, y - r, x + r, y + r), fill=tuple(int(v) for v in np.clip(c * 0.75, 0, 255)))
        d.ellipse((x - r * 0.6, y - r * 0.7, x + r * 0.4, y + r * 0.3), fill=tuple(int(v) for v in np.clip(c, 0, 255)))
    return np.asarray(pil.filter(ImageFilter.GaussianBlur(0.5)), np.float32)


def roof_tiles(rng, tones, course=64, width=96, curve=True, mortar="#3a2a20"):
    """Clay pantiles or plain tiles: overlapping courses, each tile shaded across its curve and darker under the one above."""
    polys = running(width, course, 3, offset=0.5 if not curve else 0)
    yy, xx = coords()
    face = 1.0
    if curve:
        p = (xx % width) / width
        face = 0.75 + 0.35 * np.sin(p * np.pi * 2 + 0.3) * 0.5 + 0.2
    v = (yy % course) / course
    face = face * (0.7 + 0.3 * np.clip(v * 3, 0, 1))  # shadow of the course above
    return units(rng, polys, mortar, tones, tex=0.25, tex_scale=18, face=face, soft=0.8)


def asphalt(rng, ground=("#3b3b3b", "#2b2b2c"), chips=("#5a5a58", "#6e6c68", "#1d1d1d", "#7e7a72")):
    return speckled(rng, ground, chips, sizes=((3.5, 2600), (1.8, 9000)), cloud=6, soft=0.6)


def tie_holes(img, pitch=N / 3):
    """Fair-faced concrete: the form-tie holes on a grid, and faint panel joints."""
    pil = to_pil(img)
    d = ImageDraw.Draw(pil)
    for r in range(3):
        for c in range(3):
            x, y = pitch * (c + 0.5), pitch * (r + 0.5)
            d.ellipse((x - 11, y - 11, x + 11, y + 11), fill=(122, 118, 112))
            d.ellipse((x - 7, y - 7, x + 7, y + 7), fill=(84, 81, 77))
    d.line((0, N / 2, N, N / 2), fill=(150, 146, 140), width=2)
    return np.asarray(pil.filter(ImageFilter.GaussianBlur(0.6)), np.float32)


def checker(rng, a, b, n=6):
    polys = running(N / n, N / n, 3, 0)
    img_a = units(rng, polys, "#9d9a94", [a], tex=0.05, tex_scale=6, grain_s=0.03, bevel=25, soft=0)
    img_b = units(rng, polys, "#9d9a94", [b], tex=0.05, tex_scale=6, grain_s=0.03, bevel=25, soft=0)
    yy, xx = coords()
    sel = ((xx // (N / n)).astype(int) + (yy // (N / n)).astype(int)) % 2 == 0
    return blur(np.where(sel[..., None], img_a, img_b), 0.6)


def pennies(rng, color, grout):
    pil = to_pil(shade(np.broadcast_to(rgb(grout), (N, N, 3)), 1 + grain(rng, 0.08)))
    d = ImageDraw.Draw(pil)
    r, pitch = 13, 30
    for row in range(-1, int(N / (pitch * 0.866)) + 2):
        for col in range(-1, int(N / pitch) + 2):
            x = col * pitch + (pitch / 2 if row % 2 else 0)
            y = row * pitch * 0.866
            c = rgb(color) * rng.uniform(0.95, 1.03)
            d.ellipse((x - r, y - r, x + r, y + r), fill=tuple(int(v) for v in np.clip(c * 0.93, 0, 255)))
            d.ellipse((x - r + 2, y - r + 1, x + r - 3, y + r - 3), fill=tuple(int(v) for v in np.clip(c, 0, 255)))
            d.ellipse((x - r * 0.55, y - r * 0.6, x - r * 0.1, y - r * 0.2), fill=(255, 255, 255))
    return np.asarray(pil.filter(ImageFilter.GaussianBlur(0.7)), np.float32)


def encaustic(rng, n=3, a="#ece6d8", b="#2f4a5c", c="#c9845a"):
    """Encaustic cement tiles: a flat-pigment pattern, four-fold, on each tile."""
    yy, xx = coords()
    s = N / n
    u, v = (xx % s) / s - 0.5, (yy % s) / s - 0.5
    r = np.sqrt(u * u + v * v)
    ang = np.arctan2(v, u)
    petal = (np.abs(np.cos(ang * 2)) * 0.32 > r).astype(np.float32)
    corner = (np.minimum(np.abs(np.abs(u) - 0.5), np.abs(np.abs(v) - 0.5)) < 0.06).astype(np.float32) * ((np.abs(u) + np.abs(v)) > 0.75)
    ring = ((r > 0.4) & (r < 0.45)).astype(np.float32)
    img = np.broadcast_to(rgb(a), (N, N, 3)).copy()
    img = mix(img, rgb(b), np.maximum(petal, ring))
    img = mix(img, rgb(c), np.maximum(corner, (r < 0.08).astype(np.float32)))
    img = shade(img, 0.94 + 0.1 * fbm(rng, 8, 4) + grain(rng, 0.05))
    joint = (np.minimum(np.abs(u) - 0.5, 0) > -0.004) | (np.minimum(np.abs(v) - 0.5, 0) > -0.004)
    img[joint] = rgb("#b8b2a6")
    return blur(img, 0.7)


def lino(rng, c1, c2):
    """Marbled linoleum: streaks of a lighter and darker tone dragged in one direction."""
    a = fbm(rng, 3, 6, stretch=0.25)
    b = fbm(rng, 6, 5, stretch=0.25)
    img = mix(rgb(c1), rgb(c2), a)
    img = mix(img, np.clip(rgb(c1) * 1.18, 0, 255), np.clip((b - 0.6) * 2.5, 0, 0.6))
    img = mix(img, rgb(c2) * 0.8, np.clip((0.35 - b) * 2.5, 0, 0.5))
    return shade(img, 1 + grain(rng, 0.03))


def studs(rng, color):
    """Studded rubber flooring: round raised studs on a grid, lit from the top left."""
    base = shade(np.broadcast_to(rgb(color), (N, N, 3)), 1 + grain(rng, 0.04) + 0.04 * (fbm(rng, 4, 3) - 0.5))
    yy, xx = coords()
    pitch = N / 14
    u, v = (xx % pitch) / pitch - 0.5, (yy % pitch) / pitch - 0.5
    r = np.sqrt(u * u + v * v)
    stud = r < 0.3
    light = np.clip(1 + 0.6 * (-(u + v) / 0.42) * (r > 0.18), 0.65, 1.35)
    f = np.where(stud, light * 1.06, np.where(r < 0.34, 0.75, 1))
    return blur(shade(base, f), 0.6)


def cane(rng):
    """Cane webbing: an open octagonal weave of flat cane over a dark ground."""
    pil = to_pil(np.broadcast_to(rgb("#2c2219"), (N, N, 3)))
    d = ImageDraw.Draw(pil)
    pitch = N / 14
    col1, col2 = (214, 182, 128), (196, 160, 104)
    for k in range(-30, 30):
        o = k * pitch
        d.line((o, 0, o, N), fill=col1, width=7)
        d.line((0, o, N, o), fill=col2, width=7)
        d.line((o, 0, o + N, N), fill=(206, 172, 116), width=5)
        d.line((o, 0, o - N, N), fill=(190, 154, 100), width=5)
    img = np.asarray(pil.filter(ImageFilter.GaussianBlur(0.7)), np.float32)
    return shade(img, 0.9 + 0.15 * fbm(rng, 30, 3, stretch=0.2) + grain(rng, 0.05))


# ---------------------------------------------------------------- the library
#
# Each entry: texture id, name, finish, category, and how to draw it. The first twelve are the original set, drawn by the
# functions above with their original seeds; every other texture is seeded from its id, so adding or reordering entries
# never changes another texture.

BRICK_H, BRICK_L, BRICK_J = N / 10.5, N / 10.5 * 215 / 75 + 1, 9


def bricks(tones, mortar=("#c9c2b6", "#aaa397"), bond="stretcher", scorch=0.3, h=BRICK_H, L=BRICK_L, j=BRICK_J, tex=0.3, **kw):
    hd = L / 2
    if bond == "stretcher":
        polys = running(L, h, j, 0.5)
    elif bond == "stack":
        polys = running(L, h, j, 0)
    elif bond == "flemish":
        polys = courses([(0, [L, hd]), (hd * 1.5, [L, hd])], h, j)
    elif bond == "english":
        polys = courses([(0, [L]), (hd / 2, [hd])], h, j)
    elif bond == "herringbone":
        polys = herring(L * 0.8, h * 0.8, j)
    elif bond == "basket":
        polys = basket(L * 0.75, 3, j)
    else:
        raise ValueError(bond)
    return lambda rng: units(rng, polys, mortar, tones, tex=tex, tex_scale=24, grain_s=0.14, scorch=scorch, **kw)


def tiles(color, n=4, joint=7, grout=("#d8d6d0", "#c4c1ba"), gloss=0.22, bevel=25, offset=0.0, h=None, vary=(0.95, 1.04), tex=0.07, **kw):
    w = N / n
    polys = running(w, h or w, joint, offset)
    tones = color if isinstance(color, (list, tuple)) else [color]
    return lambda rng: units(rng, polys, grout, tones, tex=tex, tex_scale=6, grain_s=0.03, soft=0.6, gloss=gloss, bevel=bevel, vary=vary, **kw)


def zellige(color):
    """Zellige: small handmade glazed tiles, each glaze pooled and uneven, with a strong highlight."""
    polys = running(N / 7, N / 7, 5, 0)
    return lambda rng: units(rng, polys, ("#e4ded2", "#d2cabc"), [color], tex=0.35, tex_scale=10, grain_s=0.03, gloss=0.3, bevel=14,
                              vary=(0.8, 1.15), soft=0.6)


def wood(light, dark, **kw):
    return lambda rng: boards(rng, light, dark, **kw)


def parquet(light, dark, pattern="herringbone", **kw):
    polys = herring(N / 3.2, N / 12.8, 3) if pattern == "herringbone" else basket(N / 4, 4, 3)
    return lambda rng: wood_units(rng, polys, light, dark, **kw)


def stone_slabs(fn, n=2, joint=4, grout="#b8b2a6", offset=0.0, h=None):
    """Any stone or concrete texture, cut into slabs with fine joints."""
    def draw(rng):
        img = fn(rng)
        polys = running(N / n, (h or N / n), joint, offset)
        lab_img = Image.new("L", (N, N), 0)
        d = ImageDraw.Draw(lab_img)
        for p in polys:
            d.polygon([(float(x), float(y)) for x, y in p], fill=255)
        m = np.asarray(lab_img.filter(ImageFilter.GaussianBlur(0.7)), np.float32)[..., None] / 255
        return img * m + rgb(grout) * (1 - m)
    return draw


C = lambda tid, name, finish, cat, draw: (tid, name, finish, cat, draw)

CATALOGUE = [
    # the original set
    C("oak", "Oak flooring", "Oiled, natural", "Wood", oak),
    C("concrete", "Polished concrete", "Sealed, matt", "Concrete", concrete),
    C("terrazzo", "Terrazzo", "Honed", "Terrazzo", terrazzo),
    C("brick", "Facing brick", "Red, flush joint", "Brick and block", brick),
    C("lime-plaster", "Lime plaster", "Smooth, white", "Plaster and paint", plaster),
    C("brushed-steel", "Brushed steel", "Satin", "Metal", steel),
    C("ceramic-tile", "Ceramic tile", "Glazed, 20 × 20", "Tile", tile),
    C("cork", "Cork", "Natural", "Resilient floors", cork),
    C("limestone", "Limestone", "Honed", "Stone", limestone),
    C("marble", "Carrara marble", "Polished", "Stone", marble),
    C("glass", "Clear glass", "Float, low iron", "Glass", glass),
    C("slate", "Slate", "Natural cleft", "Stone", slate),

    # ---- wood
    C("white-oak", "White oak", "Matt lacquer", "Wood", wood("#e2c79c", "#b8935f")),
    C("smoked-oak", "Smoked oak", "Fumed, oiled", "Wood", wood("#7d5a3c", "#4a3221")),
    C("limed-oak", "Limed oak", "White-oiled", "Wood", wood("#e9dfcd", "#b9a588", contrast=0.25)),
    C("ebonised-oak", "Ebonised oak", "Black stain, matt", "Wood", wood("#3a3430", "#191614")),
    C("rustic-oak", "Rustic oak", "Brushed, knotty", "Wood", wood("#c69a63", "#8a6237", knots=2)),
    C("walnut", "American black walnut", "Oiled", "Wood", wood("#8a6345", "#4d3322")),
    C("ash", "Ash", "Clear lacquer", "Wood", wood("#e8d6b4", "#b99d70", contrast=0.3)),
    C("maple", "Maple", "Satin lacquer", "Wood", wood("#efdcbb", "#d2b88d", streaks=0.2, contrast=0.1)),
    C("cherry", "American cherry", "Oiled", "Wood", wood("#c98a5e", "#93573a", streaks=0.25)),
    C("beech", "Steamed beech", "Lacquered", "Wood", wood("#e3b48a", "#c48e63", streaks=0.2, contrast=0.08)),
    C("birch", "Birch", "Clear matt", "Wood", wood("#efdfc3", "#d6c09a", streaks=0.18, contrast=0.08)),
    C("teak", "Teak", "Oiled", "Wood", wood("#b78350", "#7b5330", contrast=0.25)),
    C("iroko", "Iroko", "Oiled", "Wood", wood("#a4743f", "#6f4a26")),
    C("mahogany", "Sapele mahogany", "Satin", "Wood", wood("#9a4f35", "#5f2c1c", rings=(0.3, 0.45))),
    C("wenge", "Wenge", "Oiled", "Wood", wood("#5b4434", "#251a14", rings=(0.3, 0.5), contrast=0.35)),
    C("douglas-fir", "Douglas fir", "Clear oil", "Wood", wood("#e0b382", "#b2774a", rings=(0.08, 0.12), contrast=0.4)),
    C("pine", "Scots pine", "Clear lacquer", "Wood", wood("#efd3a2", "#cf9d62", knots=3, rings=(0.08, 0.12), contrast=0.35)),
    C("larch", "Siberian larch", "Untreated", "Wood", wood("#d7a874", "#a26b3c", rings=(0.09, 0.14), contrast=0.4)),
    C("cedar", "Western red cedar", "Untreated", "Wood", wood("#c0825a", "#86502f", contrast=0.3)),
    C("chestnut", "Sweet chestnut", "Oiled", "Wood", wood("#c49563", "#8d6236")),
    C("elm", "Elm", "Oiled", "Wood", wood("#b9875c", "#7b5333", figure=1.2)),
    C("jatoba", "Jatoba", "Oiled", "Wood", wood("#a6563a", "#6a2f1f", streaks=0.45)),
    C("bamboo", "Bamboo", "Strand woven", "Wood", wood("#d8b27c", "#a87d4a", rows=12, joints=2, rings=(0.5, 0.7), contrast=0.1)),
    C("reclaimed-pine", "Reclaimed pine", "Wax, aged", "Wood", wood("#b98d5d", "#6e4b2e", knots=4, rows=5, seam=0.4)),
    C("grey-oak", "Weathered oak", "Grey wash", "Wood", wood("#b5aa9a", "#7f7466", contrast=0.25)),
    C("oak-herringbone", "Oak herringbone", "Oiled", "Wood", parquet("#c99d66", "#8e6639")),
    C("walnut-herringbone", "Walnut herringbone", "Oiled", "Wood", parquet("#8a6345", "#4d3322")),
    C("oak-basket", "Oak basket-weave parquet", "Lacquered", "Wood", parquet("#d4aa73", "#9c7444", pattern="basket")),
    C("white-oak-herringbone", "White oak herringbone", "Matt lacquer", "Wood", parquet("#e2c79c", "#b8935f")),
    C("oak-wide-plank", "Oak wide plank", "Hard wax oil", "Wood", wood("#cda274", "#94693d", rows=3, joints=1)),

    # ---- timber panels and cladding
    C("larch-cladding", "Larch cladding", "Vertical, open joint", "Timber panels", wood("#d7a874", "#a26b3c", rows=6, joints=0, vertical=True, gap=8, gap_col="#2a1f16")),
    C("cedar-shiplap", "Cedar shiplap", "Horizontal", "Timber panels", wood("#c0825a", "#86502f", rows=7, joints=1, gap=5, gap_col="#4a2c1b")),
    C("silver-larch", "Silvered larch", "Weathered, vertical", "Timber panels", wood("#a9a49b", "#6f6a62", rows=6, joints=0, vertical=True, gap=6, gap_col="#2b2926")),
    C("charred-timber", "Charred timber", "Shou sugi ban", "Timber panels", charred),
    C("oak-slats", "Oak slatted panel", "On black felt", "Timber panels",
      lambda rng: profile(rng, boards(rng, "#d0a56f", "#966b3d", rows=1, joints=0, vertical=True), N / 12, "slat", depth=0.3, seam_w=0.28)),
    C("birch-ply", "Birch plywood", "Clear lacquer", "Timber panels", wood("#ecd9b6", "#cfb68b", rows=1, joints=0, rings=(0.03, 0.05), figure=2.5, contrast=0.25)),
    C("oak-veneer", "Oak veneer panel", "Crown cut", "Timber panels", wood("#d0a670", "#9b7144", rows=2, joints=0, rings=(0.03, 0.05), figure=2.5, contrast=0.3)),
    C("walnut-veneer", "Walnut veneer panel", "Crown cut", "Timber panels", wood("#8a6345", "#4d3322", rows=2, joints=0, rings=(0.03, 0.05), figure=2.5, contrast=0.3)),
    C("osb", "OSB", "Unfinished", "Timber panels", osb),
    C("mdf", "MDF", "Raw", "Timber panels", lambda rng: cloudy(rng, "#b48a5f", "#a27852", scale=30, octaves=3, grain_s=0.05)),
    C("chipboard", "Chipboard", "Raw", "Timber panels",
      lambda rng: speckled(rng, ("#c8a676", "#b89566"), ["#d9bb8c", "#a88250", "#e3cba0", "#9a7444"], sizes=((3, 6000), (1.5, 16000)), soft=0.4)),
    C("clt", "Cross-laminated timber", "Spruce, visual grade", "Timber panels", wood("#ecd2a4", "#cba06b", rows=4, joints=1, knots=2, rings=(0.08, 0.12), contrast=0.3)),
    C("wood-wool", "Wood-wool panel", "Natural", "Timber panels", wood_wool),
    C("wood-wool-white", "Wood-wool panel", "Painted white", "Timber panels",
      lambda rng: wood_wool(rng, "#e6e3dc", ("#f2f0ea", "#dcd8cf", "#ebe8e0", "#cfcac0"))),
    C("plywood-black", "Black-stained plywood", "Matt", "Timber panels", wood("#3e3a36", "#1f1c1a", rows=1, joints=0, rings=(0.03, 0.05), figure=2.5, contrast=0.3)),
    C("cork-panel", "Expanded cork board", "Dark, raw", "Timber panels",
      lambda rng: speckled(rng, ("#3d2a1c", "#2a1c12"), ["#5a3e28", "#4a3220", "#2a1a10", "#6b4a30"], sizes=((5, 4000), (2.5, 9000)), soft=0.5)),

    # ---- concrete
    C("board-marked-concrete", "Board-marked concrete", "As struck", "Concrete",
      lambda rng: shade(mix(concrete(rng), boards(rng, "#b1ada6", "#8f8b85", rows=7, joints=1, contrast=0.15, streaks=0.25), 0.5), 1)),
    C("fair-faced-concrete", "Fair-faced concrete", "Smooth, tie holes", "Concrete",
      lambda rng: tie_holes(cloudy(rng, "#bdb9b2", "#9a968f", scale=3, grain_s=0.05))),
    C("exposed-aggregate", "Exposed aggregate concrete", "Washed", "Concrete",
      lambda rng: gravel(rng, ["#b8ab98", "#8e8476", "#d1c8b8", "#6f685f", "#a69580"], n=3200, ground="#7a756d", shadow=0.7)),
    C("concrete-dark", "Charcoal concrete", "Polished", "Concrete",
      lambda rng: speckled(rng, ("#5d5b58", "#454341"), ["#7a7874", "#3a3836", "#8d8a85"], sizes=((3, 900), (1.5, 2500)), soft=0.6)),
    C("microcement-white", "Microcement", "White, sealed", "Concrete", lambda rng: cloudy(rng, "#ebe8e2", "#d2cdc4", scale=3, power=1.3)),
    C("microcement-grey", "Microcement", "Mid grey, sealed", "Concrete", lambda rng: cloudy(rng, "#a9a59f", "#878279", scale=3, power=1.3)),
    C("microcement-sand", "Microcement", "Sand, sealed", "Concrete", lambda rng: cloudy(rng, "#d7c8b0", "#b9a68a", scale=3, power=1.3)),
    C("microcement-anthracite", "Microcement", "Anthracite, sealed", "Concrete", lambda rng: cloudy(rng, "#55575a", "#393b3e", scale=3, power=1.3)),
    C("screed", "Sand-cement screed", "Power floated", "Concrete", lambda rng: cloudy(rng, "#a7a196", "#8c867b", scale=5, grain_s=0.08)),
    C("concrete-block", "Concrete block", "Fair-faced", "Brick and block",
      lambda rng: units(rng, running(N / 2.2, N / 4.4, 10, 0.5), ("#b9b4ab", "#a19c93"), ["#a8a49c", "#9a968e", "#b2aea6"],
                        tex=0.45, tex_scale=48, grain_s=0.2, soft=0.6)),
    C("concrete-paver", "Precast concrete paving", "600 × 600", "Landscape",
      lambda rng: units(rng, running(N / 2, N / 2, 8, 0), "#6e6a64", ["#a7a39c", "#9e9a93", "#aeaaa2"], tex=0.25, tex_scale=12, grain_s=0.1)),
    C("rammed-earth", "Rammed earth", "Stabilised", "Concrete",
      lambda rng: banded(rng, "#c89a72", "#9c6b48", bands=9, wobble=0.04, stretch=6, grain_s=0.08, accent="#d9b58e")),
    C("gfrc", "GFRC panel", "Light grey, acid etched", "Concrete", lambda rng: cloudy(rng, "#cfcbc4", "#b7b2aa", scale=6, grain_s=0.06)),
    C("terracotta-concrete", "Pigmented concrete", "Terracotta", "Concrete", lambda rng: cloudy(rng, "#b56f4f", "#94563b", scale=3, grain_s=0.05)),

    # ---- stone
    C("portland-stone", "Portland stone", "Sawn", "Stone",
      lambda rng: speckled(rng, ("#e6e0d1", "#d4ccb9"), ["#c2b8a2", "#f2eee4", "#b2a68c"], sizes=((2.5, 1500), (1.2, 6000)), soft=0.6)),
    C("bath-stone", "Bath stone", "Rubbed", "Stone", lambda rng: banded(rng, "#e2cfa4", "#c9b083", bands=4, wobble=0.1, stretch=4)),
    C("jura-limestone", "Jura limestone", "Honed, beige", "Stone",
      lambda rng: speckled(rng, ("#d7c6a3", "#c4b088"), ["#a8957a", "#e3d6bb", "#8c7a63"], sizes=((4, 300), (2, 1600)), soft=0.7)),
    C("limestone-grey", "Blue-grey limestone", "Honed", "Stone",
      lambda rng: speckled(rng, ("#8d9196", "#757a80"), ["#a5a9ad", "#63676d", "#b3b6b8"], sizes=((2, 900), (1, 3000)), soft=0.6)),
    C("travertine", "Travertine", "Honed, unfilled", "Stone", lambda rng: banded(rng, "#e3d2b5", "#c8b18e", bands=10, pits=420, stretch=8)),
    C("travertine-silver", "Silver travertine", "Honed, filled", "Stone", lambda rng: banded(rng, "#cfccc4", "#a9a59c", bands=10, pits=220, pit_col="#8e8a82", stretch=8)),
    C("travertine-noce", "Noce travertine", "Tumbled", "Stone", lambda rng: banded(rng, "#b48d66", "#8a6543", bands=12, pits=300, pit_col="#6a4c32", stretch=8)),
    C("sandstone-buff", "Buff sandstone", "Sawn", "Stone", lambda rng: banded(rng, "#d9c29a", "#bca077", bands=5, wobble=0.05, stretch=5)),
    C("sandstone-red", "Red sandstone", "Sawn", "Stone", lambda rng: banded(rng, "#b46a4f", "#8d4c36", bands=6, wobble=0.05, stretch=5, accent="#c98d6b")),
    C("sandstone-yellow", "Yorkstone", "Riven", "Stone", lambda rng: banded(rng, "#c8b38a", "#8e8066", bands=6, wobble=0.15, stretch=3, accent="#a88f6a")),
    C("granite-grey", "Grey granite", "Flamed", "Stone",
      lambda rng: speckled(rng, ("#9d9d9b", "#8b8b89"), ["#2d2d2f", "#e6e3df", "#6b6a69", "#bdb9b4"], sizes=((3.5, 6000), (1.8, 16000)), soft=0.5)),
    C("granite-black", "Black granite", "Polished", "Stone",
      lambda rng: speckled(rng, ("#2a2a2c", "#1c1c1e"), ["#4a4a4d", "#0f0f10", "#6e6d6b"], sizes=((2.5, 4000), (1.4, 10000)), soft=0.5)),
    C("granite-pink", "Pink granite", "Honed", "Stone",
      lambda rng: speckled(rng, ("#c4958a", "#b0837a"), ["#2b2a2c", "#e7d6cc", "#9d6b62", "#d9aea2"], sizes=((4, 5000), (2, 13000)), soft=0.5)),
    C("granite-white", "White granite", "Bush hammered", "Stone",
      lambda rng: speckled(rng, ("#d9d6d1", "#c8c5bf"), ["#3a393b", "#f0eeea", "#9a9895"], sizes=((3, 3000), (1.5, 9000)), soft=0.5)),
    C("granite-kashmir", "Kashmir white granite", "Polished", "Stone",
      lambda rng: speckled(rng, ("#e2ddd7", "#d3ccc4"), ["#8a5a4f", "#55524f", "#f2efea", "#b9a99f"], sizes=((3, 1600), (1.5, 6000)), soft=0.5)),
    C("basalt", "Basalt", "Honed", "Stone",
      lambda rng: speckled(rng, ("#4b4c4e", "#3c3d3f"), ["#5f6062", "#2f3032", "#6d6e6f"], sizes=((1.5, 9000),), soft=0.6)),
    C("bluestone", "Bluestone", "Sawn", "Stone",
      lambda rng: speckled(rng, ("#5f6b75", "#4c5761"), ["#7a858e", "#3f4950", "#8e979e"], sizes=((1.5, 7000),), soft=0.6)),
    C("quartzite", "Quartzite", "Leathered", "Stone",
      lambda rng: veined(rng, ("#dcd9d2", "#c5c0b6"), "#8f8578", strength=0.5, angle=0.1, warp=0.5)),
    C("calacatta", "Calacatta marble", "Polished", "Stone",
      lambda rng: veined(rng, ("#f6f4ef", "#ebe7e0"), "#8c8781", gold="#b49b72", strength=0.9, freqs=((0.7, 1.1, 0.01), (1.5, 0.8, 0.003)))),
    C("statuario", "Statuario marble", "Polished", "Stone",
      lambda rng: veined(rng, ("#f7f7f6", "#ecebea"), "#5f6164", strength=0.85, freqs=((0.6, 1.2, 0.012), (1.2, 0.9, 0.004)))),
    C("arabescato", "Arabescato marble", "Honed", "Stone",
      lambda rng: veined(rng, ("#f2f1ef", "#e4e2df"), "#6d6f73", strength=0.9, freqs=((1.3, 1.5, 0.02), (2.2, 1.0, 0.006), (3.5, 0.8, 0.002)))),
    C("nero-marquina", "Nero Marquina marble", "Polished", "Stone",
      lambda rng: veined(rng, ("#1f1f21", "#111113"), "#e8e6e1", strength=0.85, cloud_amt=0.05)),
    C("verde-guatemala", "Verde Guatemala marble", "Polished", "Stone",
      lambda rng: veined(rng, ("#2f4a3c", "#1b2e25"), "#b9c9bc", strength=0.6, freqs=((1.5, 1.5, 0.01), (3, 1.2, 0.004), (5, 1, 0.002)))),
    C("emperador", "Emperador marble", "Polished", "Stone",
      lambda rng: veined(rng, ("#6b4b37", "#4b3224"), "#d6c2aa", strength=0.6, freqs=((1.8, 1.6, 0.006), (3.4, 1.3, 0.002), (5.5, 1, 0.001)))),
    C("rosso-levanto", "Rosso Levanto marble", "Honed", "Stone",
      lambda rng: veined(rng, ("#7a3f3a", "#5a2a28"), "#c8c2b8", strength=0.7, freqs=((1.5, 1.6, 0.008), (3, 1.2, 0.003)))),
    C("breccia", "Breccia Pernice marble", "Honed", "Stone",
      lambda rng: crazy(rng, ["#c99a7e", "#b5826a", "#d8b49c", "#9d6c58"], joint="#e5d5c6", n=55)),
    C("onyx-honey", "Honey onyx", "Polished, backlit", "Stone",
      lambda rng: banded(rng, "#f2c77e", "#c78b3e", bands=14, wobble=0.35, stretch=1.5, grain_s=0.02, accent="#fbe6b8")),
    C("onyx-white", "White onyx", "Polished", "Stone",
      lambda rng: banded(rng, "#f3efe6", "#d9d0bf", bands=12, wobble=0.4, stretch=1.5, grain_s=0.02, accent="#c9b79a")),
    C("slate-green", "Green slate", "Riven", "Stone", lambda rng: banded(rng, "#6d7a6a", "#4e5a4c", bands=8, wobble=0.1, stretch=4, grain_s=0.07)),
    C("slate-paving", "Slate paving", "Riven, 600 × 300", "Stone", stone_slabs(slate, n=2, h=N / 4, offset=0.5, grout="#3a3d41")),
    C("limestone-paving", "Limestone paving", "Honed, 600 × 600", "Stone", stone_slabs(limestone, n=2, grout="#bfb39b")),
    C("flagstone", "Flagstone", "Crazy paving", "Landscape", lambda rng: crazy(rng, ["#a79c88", "#8e8574", "#b9ad97", "#7d7466", "#c2b49c"])),
    C("flint", "Knapped flint", "Coursed", "Stone",
      lambda rng: gravel(rng, ["#2d2c2e", "#45403c", "#1e1d1f", "#5a5550", "#3a3a3d"], n=380, ground="#d8d0c2", shadow=0.7)),
    C("stone-wall", "Rubble stone wall", "Lime pointed", "Stone",
      lambda rng: crazy(rng, ["#9c907c", "#7e7462", "#b0a48e", "#6d6354", "#a59882"], joint="#d6cdbd", n=110)),

    # ---- brick and block
    C("brick-buff", "Buff brick", "Stretcher bond", "Brick and block", bricks(["#d7b98c", "#c9a877", "#e0c69e", "#bf9c6a"])),
    C("brick-london-stock", "London stock brick", "Flemish bond", "Brick and block",
      bricks(["#d2ae74", "#b98f5a", "#8d6e4c", "#c9a26b", "#6c5440"], bond="flemish", scorch=0.5)),
    C("brick-yellow", "Yellow stock brick", "Stretcher bond", "Brick and block", bricks(["#e0c27f", "#d4b06a", "#e7cd92"])),
    C("brick-blue", "Blue engineering brick", "Stretcher bond", "Brick and block",
      bricks(["#3a3d48", "#2f323b", "#454955", "#34363f"], mortar=("#8f8b84", "#7a766f"), scorch=0, tex=0.15)),
    C("brick-white-glazed", "White glazed brick", "Stack bond", "Brick and block",
      bricks(["#f3f1ec", "#ebe8e1"], mortar=("#d4d1ca", "#c6c3bb"), bond="stack", scorch=0, tex=0.05, gloss=0.2, bevel=20)),
    C("brick-grey", "Grey brick", "Stretcher bond, dark mortar", "Brick and block",
      bricks(["#8d8a86", "#7b7874", "#9c9894", "#6d6a67"], mortar=("#4e4c49", "#3f3d3a"))),
    C("brick-brown", "Brown brick", "English bond", "Brick and block", bricks(["#7a5240", "#6a4636", "#8b5e48", "#5e3e30"], bond="english")),
    C("brick-handmade", "Handmade multi brick", "Flemish bond", "Brick and block",
      bricks(["#a44d35", "#c27750", "#8f5b3f", "#b36a45", "#7d4a35", "#c9915f"], bond="flemish", scorch=0.5, tex=0.45)),
    C("brick-red-stack", "Red brick", "Stack bond", "Brick and block", bricks(["#a44d35", "#9a4a36", "#b35c3f"], bond="stack")),
    C("brick-white-painted", "Painted brick", "White masonry paint", "Brick and block",
      bricks(["#efede8", "#e8e5df"], mortar=("#e2dfd8", "#d6d3cc"), scorch=0, tex=0.12)),
    C("brick-paver", "Clay pavers", "Herringbone", "Landscape", bricks(["#a8553a", "#94493a", "#b8654a", "#874230"], mortar=("#b5ab9b", "#a0978a"), bond="herringbone")),
    C("brick-basket", "Clay pavers", "Basket weave", "Landscape", bricks(["#b0603f", "#9c5034", "#c07250"], mortar=("#b5ab9b", "#a0978a"), bond="basket")),
    C("brick-slip", "Brick slips", "Grey, stack bond", "Brick and block",
      bricks(["#b5afa6", "#a49e95", "#c3bdb4"], mortar=("#5c5a56", "#4d4b47"), bond="stack", h=N / 16, L=N / 16 * 215 / 50)),
    C("roman-brick", "Long-format brick", "Raked joint", "Brick and block",
      bricks(["#c7b9a6", "#b5a690", "#d4c7b4", "#a89880"], mortar=("#6e675d", "#5b554c"), h=N / 18, L=N / 2.2, j=7)),
    C("clay-block", "Hollow clay block", "Fair-faced", "Brick and block",
      lambda rng: units(rng, running(N / 2, N / 3.2, 10, 0.5), ("#c4b8a6", "#b2a694"), ["#c07a55", "#b36e4a", "#cb8762"],
                        tex=0.3, tex_scale=12, grain_s=0.12, face=profile(rng, np.ones((N, N, 3), np.float32) * 255, N / 22, "sine", vertical=False, depth=0.08)[..., 0] / 255)),
    C("aircrete", "Aerated concrete block", "Fair-faced", "Brick and block",
      lambda rng: units(rng, running(N / 1.6, N / 3.6, 6, 0.5), "#c9c6c0", ["#dad7d0", "#d3d0c9"], tex=0.2, tex_scale=60, grain_s=0.25, soft=0.5)),
    C("glass-block", "Glass block", "Clear, stack bond", "Glass", glass_block),

    # ---- tile
    C("subway-white", "Metro tile", "White gloss, 200 × 100", "Tile", tiles("#f4f3ef", n=4, h=N / 8, offset=0.5)),
    C("subway-green", "Metro tile", "Bottle green gloss", "Tile", tiles("#2f5a46", n=4, h=N / 8, offset=0.5, vary=(0.85, 1.12))),
    C("subway-black", "Metro tile", "Black gloss", "Tile", tiles("#1f2124", n=4, h=N / 8, offset=0.5, grout=("#5d5d5b", "#4e4e4c"))),
    C("subway-vertical", "Metro tile", "Cream, vertical stack", "Tile",
      lambda rng: np.ascontiguousarray(np.rot90(tiles("#eee6d4", n=4, h=N / 8, offset=0)(rng)))),
    C("tile-white-square", "Ceramic tile", "White matt, 150 × 150", "Tile", tiles("#efede8", n=5, gloss=0.05)),
    C("tile-sage", "Ceramic tile", "Sage glaze", "Tile", tiles("#9eae92", n=5, vary=(0.9, 1.08))),
    C("tile-terracotta-glaze", "Ceramic tile", "Terracotta glaze", "Tile", tiles("#c06a46", n=5, vary=(0.88, 1.1))),
    C("tile-ochre", "Ceramic tile", "Ochre glaze", "Tile", tiles("#d4a03c", n=5, vary=(0.88, 1.1))),
    C("tile-cobalt", "Ceramic tile", "Cobalt glaze", "Tile", tiles("#2d4f9a", n=5, vary=(0.88, 1.12))),
    C("tile-pink", "Ceramic tile", "Blush pink", "Tile", tiles("#e6c1b8", n=5)),
    C("tile-checker", "Checkerboard tile", "Black and white", "Tile",
      lambda rng: checker(rng, "#f1efea", "#1f2023")),
    C("hex-white", "Hexagon tile", "White matt", "Tile",
      lambda rng: units(rng, hexes(N / 8, 7), ("#bdbab4", "#adaaa4"), ["#efede8", "#e7e4de"], tex=0.06, tex_scale=6, grain_s=0.03, bevel=20)),
    C("hex-terracotta", "Terracotta hexagon", "Sealed", "Tile",
      lambda rng: units(rng, hexes(N / 6, 8), ("#cfc6b8", "#bbb2a4"), ["#b8613f", "#a8563a", "#c4704c", "#9a4d33"], tex=0.35, tex_scale=12, grain_s=0.1)),
    C("hex-mosaic", "Hexagon mosaic", "Grey and white", "Tile",
      lambda rng: units(rng, hexes(N / 22, 4), ("#d6d3cd", "#c8c5bf"), ["#f0eeea", "#f0eeea", "#f0eeea", "#7a7c80"], tex=0.04, tex_scale=6, grain_s=0.03, bevel=10)),
    C("mosaic-blue", "Glass mosaic", "Pool blue, 25 × 25", "Tile",
      lambda rng: units(rng, running(N / 20, N / 20, 4, 0), ("#e6e8e8", "#d8dada"), ["#3f8fb5", "#5aa5c5", "#2f7aa3", "#7cbdd3"], tex=0.1, tex_scale=6, gloss=0.25, bevel=12)),
    C("mosaic-penny", "Penny round mosaic", "White", "Tile", lambda rng: pennies(rng, "#f1f0ec", "#c9c6bf")),
    C("zellige-white", "Zellige", "White", "Tile", zellige("#ece8de")),
    C("zellige-green", "Zellige", "Emerald", "Tile", zellige("#2f6b52")),
    C("zellige-blue", "Zellige", "Indigo", "Tile", zellige("#2f4a7a")),
    C("zellige-pink", "Zellige", "Rose", "Tile", zellige("#d6a49a")),
    C("quarry-tile", "Quarry tile", "Red, 150 × 150", "Tile",
      lambda rng: units(rng, running(N / 5, N / 5, 9, 0), ("#5f5952", "#4f4a44"), ["#a2482f", "#94402a", "#b0533a"], tex=0.3, tex_scale=12, grain_s=0.1, scorch=0.3)),
    C("terracotta-floor", "Terracotta floor tile", "Handmade, waxed", "Tile",
      lambda rng: units(rng, running(N / 3, N / 3, 10, 0), ("#cfc6b8", "#bbb2a4"), ["#c27350", "#b4653f", "#cf8460", "#a9593a"], tex=0.45, tex_scale=10, grain_s=0.1, scorch=0.4)),
    C("porcelain-grey", "Porcelain tile", "Grey, 600 × 1200", "Tile",
      lambda rng: units(rng, running(N, N / 2, 3, 0.5), "#7b7a77", ["#9c9a96"], tex=0.2, tex_scale=4, grain_s=0.04, vary=(0.97, 1.03), soft=0.5)),
    C("porcelain-stone", "Porcelain tile", "Stone effect, 600 × 600", "Tile", stone_slabs(lambda rng: cloudy(rng, "#cbc3b4", "#b0a796", grain_s=0.05), n=2, joint=3, grout="#a49d91")),
    C("encaustic", "Encaustic cement tile", "Patterned", "Tile", lambda rng: encaustic(rng)),

    # ---- terrazzo
    C("terrazzo-grey", "Terrazzo", "Grey, fine chip", "Terrazzo",
      lambda rng: speckled(rng, ("#b8b6b2", "#a9a7a3"), ["#efede9", "#6a6866", "#3e3d3c", "#d6d3ce"], sizes=((7, 400), (3.5, 2000), (1.5, 6000)))),
    C("terrazzo-pink", "Terrazzo", "Pink, mixed chip", "Terrazzo",
      lambda rng: speckled(rng, ("#e9cfc5", "#dfc0b4"), ["#b45f4f", "#f4ebe6", "#7d6a63", "#d48f78", "#a3a19c"], sizes=((14, 120), (7, 600), (3, 2600)))),
    C("terrazzo-green", "Terrazzo", "Green, large chip", "Terrazzo",
      lambda rng: speckled(rng, ("#dfe2da", "#d0d4ca"), ["#2f5e4a", "#6f9a83", "#eceee8", "#1d3a2d", "#b5c4b4"], sizes=((22, 70), (11, 300), (4, 2200)))),
    C("terrazzo-black", "Terrazzo", "Black, white chip", "Terrazzo",
      lambda rng: speckled(rng, ("#2c2c2e", "#222224"), ["#f0eee9", "#bdbab4", "#77746f", "#e0dcd3"], sizes=((10, 200), (5, 1100), (2, 5000)))),
    C("terrazzo-venetian", "Venetian terrazzo", "Polished, coloured chip", "Terrazzo",
      lambda rng: speckled(rng, ("#e6dccb", "#d8cbb6"), ["#9e3b2e", "#d8a03a", "#2f4f6b", "#f2ece0", "#5b6b4a", "#8a8178"], sizes=((9, 900), (4, 4000), (2, 9000)))),
    C("terrazzo-blue", "Terrazzo", "Blue binder", "Terrazzo",
      lambda rng: speckled(rng, ("#9fb4cc", "#8fa6c0"), ["#f2f2ef", "#2c3e5c", "#d8b25a", "#6f86a6"], sizes=((12, 160), (6, 700), (2.5, 3200)))),
    C("terrazzo-warm", "Terrazzo", "Warm white, marble chip", "Terrazzo",
      lambda rng: speckled(rng, ("#efe8dc", "#e6ddcd"), ["#c9b9a2", "#a58f74", "#f7f2ea", "#8b7a68"], sizes=((16, 120), (8, 600), (3, 3000)))),

    # ---- plaster and paint
    C("tadelakt", "Tadelakt", "Burnished, ochre", "Plaster and paint", lambda rng: shade(cloudy(rng, "#d2a873", "#b98a55", scale=2, power=1.5), 1)),
    C("venetian-plaster", "Venetian plaster", "Polished, warm grey", "Plaster and paint",
      lambda rng: mix(cloudy(rng, "#cdc6bb", "#a8a094", scale=4, power=1.6), WHITE, 0.25 * np.clip(fbm(rng, 3, 5) - 0.55, 0, 1) * 3)),
    C("clay-plaster", "Clay plaster", "Natural earth", "Plaster and paint", lambda rng: cloudy(rng, "#c7a88a", "#ad8d6f", scale=3, grain_s=0.07)),
    C("clay-plaster-white", "Clay plaster", "White kaolin", "Plaster and paint", lambda rng: cloudy(rng, "#ebe6dc", "#d9d2c4", scale=3, grain_s=0.06)),
    C("lime-plaster-pink", "Lime plaster", "Rose pigment", "Plaster and paint", lambda rng: cloudy(rng, "#e4c3b3", "#d1a996", scale=3, power=1.4)),
    C("lime-wash-blue", "Limewash", "Grey-blue", "Plaster and paint", lambda rng: cloudy(rng, "#a9b6bd", "#8c9ba3", scale=3, power=1.2, grain_s=0.04)),
    C("render-white", "Silicone render", "White, 1.5 mm grain", "Plaster and paint",
      lambda rng: speckled(rng, ("#efede8", "#e4e1db"), ["#d4d0c8", "#fbfaf7"], sizes=((1.6, 18000),), soft=0.5)),
    C("render-sand", "Scraped render", "Sand", "Plaster and paint",
      lambda rng: speckled(rng, ("#d6c7ac", "#c8b799"), ["#b9a787", "#e4d7bf"], sizes=((1.8, 16000),), soft=0.5)),
    C("pebbledash", "Pebbledash", "Natural", "Plaster and paint",
      lambda rng: gravel(rng, ["#cbbfa8", "#a99a80", "#ded3c0", "#8d7f69"], n=4200, ground="#bdb4a2", shadow=0.65)),
    C("paint-white", "Paint", "Warm white, matt", "Plaster and paint", lambda rng: paint(rng, "#f2efe8")),
    C("paint-off-white", "Paint", "Bone, matt", "Plaster and paint", lambda rng: paint(rng, "#e6dfd0")),
    C("paint-sage", "Paint", "Sage green, matt", "Plaster and paint", lambda rng: paint(rng, "#a3ae94")),
    C("paint-olive", "Paint", "Olive, eggshell", "Plaster and paint", lambda rng: paint(rng, "#6f7148", 0.08)),
    C("paint-terracotta", "Paint", "Terracotta, matt", "Plaster and paint", lambda rng: paint(rng, "#bd6e4e")),
    C("paint-ochre", "Paint", "Yellow ochre, matt", "Plaster and paint", lambda rng: paint(rng, "#d2a24c")),
    C("paint-navy", "Paint", "Navy, matt", "Plaster and paint", lambda rng: paint(rng, "#2d3b55")),
    C("paint-charcoal", "Paint", "Charcoal, matt", "Plaster and paint", lambda rng: paint(rng, "#3d3e40")),
    C("paint-pink", "Paint", "Plaster pink, matt", "Plaster and paint", lambda rng: paint(rng, "#e2bfb0")),
    C("paint-sky", "Paint", "Pale blue, matt", "Plaster and paint", lambda rng: paint(rng, "#bcd0db")),
    C("paint-oxblood", "Paint", "Oxblood, eggshell", "Plaster and paint", lambda rng: paint(rng, "#6e2a2a", 0.08)),
    C("paint-forest", "Paint", "Forest green, matt", "Plaster and paint", lambda rng: paint(rng, "#2f4a3a")),
    C("paint-grey", "Paint", "Warm grey, matt", "Plaster and paint", lambda rng: paint(rng, "#a7a299")),

    # ---- metal
    C("stainless-polished", "Stainless steel", "Mirror polished", "Metal", lambda rng: polished(rng, "#b7bcc2", 0.5)),
    C("aluminium-anodised", "Anodised aluminium", "Natural, satin", "Metal", lambda rng: brushed(rng, "#c3c6c9", light_amt=0.12)),
    C("aluminium-bronze", "Anodised aluminium", "Bronze", "Metal", lambda rng: brushed(rng, "#7d6450", light_amt=0.15)),
    C("aluminium-black", "Anodised aluminium", "Black", "Metal", lambda rng: brushed(rng, "#3a3a3c", light_amt=0.15)),
    C("aluminium-champagne", "Anodised aluminium", "Champagne", "Metal", lambda rng: brushed(rng, "#c9b896", light_amt=0.15)),
    C("powder-coat-grey", "Powder-coated steel", "Anthracite RAL 7016", "Metal", lambda rng: paint(rng, "#3d4349", 0.12)),
    C("powder-coat-white", "Powder-coated steel", "Signal white", "Metal", lambda rng: paint(rng, "#eeeeea", 0.12)),
    C("powder-coat-green", "Powder-coated steel", "Moss green", "Metal", lambda rng: paint(rng, "#3c4d3a", 0.12)),
    C("copper", "Copper", "Bright, brushed", "Metal", lambda rng: brushed(rng, "#c7835a", light_amt=0.3)),
    C("copper-patina", "Copper", "Pre-patinated green", "Metal",
      lambda rng: patina(rng, ("#6aa292", "#4f8476"), [("#9cc9b7", 0.4, 5), ("#6b5240", 0.15, 3)], amount=0.7)),
    C("copper-weathered", "Copper", "Weathered brown", "Metal",
      lambda rng: patina(rng, ("#7e4d34", "#5d3726"), [("#a56a47", 0.35, 5), ("#4d8a7a", 0.12, 4)], amount=0.6)),
    C("brass", "Brass", "Brushed", "Metal", lambda rng: brushed(rng, "#c8a560", light_amt=0.3)),
    C("brass-aged", "Brass", "Antique, waxed", "Metal",
      lambda rng: patina(rng, ("#a5844a", "#7d6235"), [("#5a4626", 0.35, 6), ("#c9a866", 0.3, 4)], amount=0.6)),
    C("bronze", "Bronze", "Statuary dark", "Metal",
      lambda rng: patina(rng, ("#5b4532", "#3f2f22"), [("#7c6146", 0.3, 5), ("#2c211a", 0.3, 3)], amount=0.6)),
    C("zinc", "Zinc", "Pre-weathered grey", "Metal",
      lambda rng: profile(rng, patina(rng, ("#8f969c", "#7c838a"), [("#a4aab0", 0.3, 4)], amount=0.5), N / 4, "seam", seam_w=0.04)),
    C("zinc-anthracite", "Zinc", "Anthracite, standing seam", "Roofing",
      lambda rng: profile(rng, patina(rng, ("#4c5054", "#3e4245"), [("#5d6266", 0.3, 4)], amount=0.5), N / 4, "seam", seam_w=0.04)),
    C("corten", "Weathering steel", "Corten, stable patina", "Metal",
      lambda rng: patina(rng, ("#8d4a26", "#6d3519"), [("#a9612f", 0.4, 6), ("#4e2814", 0.3, 4), ("#c07a42", 0.15, 10)], amount=0.7, spots=900)),
    C("mild-steel", "Mild steel", "Mill scale, waxed", "Metal",
      lambda rng: patina(rng, ("#4c4d50", "#36373a"), [("#6a6c70", 0.3, 4), ("#5b4a3e", 0.12, 6)], amount=0.6, spots=300)),
    C("blackened-steel", "Blackened steel", "Hot rolled, lacquered", "Metal",
      lambda rng: patina(rng, ("#2f3033", "#1f2022"), [("#4b4c50", 0.25, 3), ("#3a3540", 0.2, 5)], amount=0.7)),
    C("galvanised", "Galvanised steel", "Hot-dip, spangled", "Metal", spangle),
    C("perforated-steel", "Perforated steel", "Round holes, 60° pitch", "Metal",
      lambda rng: perforated(rng, brushed(rng, "#a9adb2", light_amt=0.15))),
    C("perforated-bronze", "Perforated aluminium", "Bronze, square holes", "Metal",
      lambda rng: perforated(rng, brushed(rng, "#7d6450", light_amt=0.15), pitch=22, r=6, stagger=False, square=True, hole_col="#151515")),
    C("expanded-mesh", "Expanded metal mesh", "Galvanised", "Metal", lambda rng: expanded(rng, "#aeb3b8")),
    C("expanded-mesh-black", "Expanded metal mesh", "Black", "Metal", lambda rng: expanded(rng, "#45464a", bg="#d8d6d0")),
    C("chequer-plate", "Chequer plate", "Aluminium", "Metal", tread),
    C("corrugated", "Corrugated steel", "Galvanised", "Roofing",
      lambda rng: profile(rng, brushed(rng, "#b5babf", light_amt=0.1, direction="v"), N / 10, "sine", depth=0.22)),
    C("corrugated-red", "Corrugated sheet", "Oxide red", "Roofing",
      lambda rng: profile(rng, paint(rng, "#8a3a2c"), N / 10, "sine", depth=0.25)),
    C("trapezoidal", "Profiled metal cladding", "Goosewing grey", "Metal",
      lambda rng: profile(rng, paint(rng, "#8e959b", 0.05), N / 5, "trapezoid", depth=0.2)),
    C("standing-seam-copper", "Standing seam", "Copper", "Roofing",
      lambda rng: profile(rng, brushed(rng, "#c07a52", light_amt=0.25, direction="v"), N / 4, "seam", seam_w=0.04)),

    # ---- glass
    C("glass-frosted", "Frosted glass", "Acid etched", "Glass", lambda rng: glass_tint(rng, "#e8eeee", "#cfdcdc", streak=0.3, frost=0.55)),
    C("glass-reeded", "Reeded glass", "Clear, vertical reeds", "Glass",
      lambda rng: profile(rng, glass_tint(rng, "#dceeee", "#a9cccf"), N / 24, "flute", depth=0.18)),
    C("glass-fluted", "Fluted glass", "Frosted, wide flutes", "Glass",
      lambda rng: profile(rng, glass_tint(rng, "#e8eeee", "#cfdcdc", streak=0.3, frost=0.4), N / 12, "flute", depth=0.14)),
    C("glass-grey", "Tinted glass", "Grey", "Glass", lambda rng: glass_tint(rng, "#a7adb0", "#6f777c", edge="#4c5458")),
    C("glass-bronze", "Tinted glass", "Bronze", "Glass", lambda rng: glass_tint(rng, "#c2a98d", "#8d7258", edge="#6b5440")),
    C("glass-blue", "Solar control glass", "Blue reflective", "Glass", lambda rng: glass_tint(rng, "#9ab8cf", "#5f86a6", edge="#3f6380", streak=0.9)),
    C("mirror", "Mirror", "Silvered", "Glass", lambda rng: polished(rng, "#c9d0d3", 0.6)),
    C("mirror-bronze", "Mirror", "Bronze", "Glass", lambda rng: polished(rng, "#a98c6c", 0.5)),
    C("glass-backpainted", "Back-painted glass", "Dark green", "Glass", lambda rng: polished(rng, "#2f4a3e", 0.25)),
    C("polycarbonate", "Polycarbonate", "Opal, twin-wall", "Glass",
      lambda rng: profile(rng, glass_tint(rng, "#eef1f1", "#d7dfdf", streak=0.2, frost=0.5), N / 24, "slat", depth=0.05, seam_w=0.08)),

    # ---- textiles and soft finishes
    C("linen-natural", "Linen", "Natural, plain weave", "Textiles", lambda rng: weave(rng, "#cbbba0", "#c2b194", period=7)),
    C("linen-white", "Linen", "Optical white", "Textiles", lambda rng: weave(rng, "#f1eee8", "#e7e3db", period=7, relief=0.15)),
    C("cotton-blue", "Cotton canvas", "Indigo", "Textiles", lambda rng: weave(rng, "#33456b", "#3f5279", period=6)),
    C("wool-grey", "Wool", "Grey flannel twill", "Textiles", lambda rng: weave(rng, "#8b8c8e", "#7d7e80", period=5, twill=True, fuzz=1.0)),
    C("wool-tweed", "Tweed", "Herringbone, brown", "Textiles", lambda rng: weave(rng, "#7a6248", "#b19a78", period=6, twill=True, slub=0.3)),
    C("felt-grey", "Wool felt", "Mid grey", "Textiles", lambda rng: felt(rng, "#8f9194")),
    C("felt-green", "Wool felt", "Forest", "Textiles", lambda rng: felt(rng, "#3d5a47")),
    C("felt-mustard", "Wool felt", "Mustard", "Textiles", lambda rng: felt(rng, "#c69a3c")),
    C("acoustic-felt", "PET acoustic felt", "Charcoal", "Textiles", lambda rng: felt(rng, "#4a4b4e", fibre=0.14)),
    C("boucle", "Bouclé", "Cream", "Textiles", lambda rng: loops(rng, "#d6cfc2", ["#f2ede3", "#e8e1d4", "#ddd4c4"], r=3.6, pitch=6, jitter=2)),
    C("velvet-green", "Velvet", "Emerald", "Textiles", lambda rng: velvet(rng, "#2f6a4f")),
    C("velvet-rust", "Velvet", "Rust", "Textiles", lambda rng: velvet(rng, "#a35234")),
    C("velvet-blue", "Velvet", "Midnight", "Textiles", lambda rng: velvet(rng, "#273352")),
    C("leather-tan", "Leather", "Tan, aniline", "Textiles", lambda rng: leather(rng, "#b07a4a", "#8d5c33")),
    C("leather-black", "Leather", "Black", "Textiles", lambda rng: leather(rng, "#2f2b29", "#1d1a19")),
    C("leather-cognac", "Leather", "Cognac", "Textiles", lambda rng: leather(rng, "#8a4b2a", "#6a3519")),
    C("carpet-loop", "Loop-pile carpet", "Grey", "Textiles", lambda rng: loops(rng, "#6b6c6e", ["#8f9093", "#7d7e81", "#a2a3a5"], r=2.6, pitch=6, jitter=0.6, ring=False)),
    C("carpet-cut", "Cut-pile carpet", "Oatmeal", "Textiles", lambda rng: felt(rng, "#bfb29b", fibre=0.2)),
    C("carpet-tile", "Carpet tiles", "Charcoal, quarter turn", "Textiles",
      lambda rng: units(rng, running(N / 2, N / 2, 2, 0), "#2a2a2c", ["#4c4d50", "#45464a"], tex=0.35, tex_scale=80, grain_s=0.25, soft=0.6)),
    C("sisal", "Sisal", "Boucle weave", "Textiles", lambda rng: weave(rng, "#c6a979", "#b49465", period=14, slub=0.35, relief=0.45)),
    C("jute", "Jute", "Basket weave", "Textiles", lambda rng: weave(rng, "#a8895d", "#94764c", period=18, slub=0.4, relief=0.5, fuzz=0.8)),
    C("seagrass", "Seagrass", "Natural", "Textiles", lambda rng: weave(rng, "#9fa071", "#8c8c5f", period=20, twill=True, slub=0.3, relief=0.5)),
    C("rattan", "Rattan cane webbing", "Natural", "Textiles", lambda rng: cane(rng)),

    # ---- resilient floors
    C("lino-grey", "Linoleum", "Marbled grey", "Resilient floors", lambda rng: lino(rng, "#9fa2a3", "#7b7e80")),
    C("lino-terracotta", "Linoleum", "Marbled terracotta", "Resilient floors", lambda rng: lino(rng, "#bd6f52", "#984f37")),
    C("lino-sage", "Linoleum", "Marbled sage", "Resilient floors", lambda rng: lino(rng, "#a7b39a", "#869479")),
    C("lino-blue", "Linoleum", "Marbled blue", "Resilient floors", lambda rng: lino(rng, "#6c88a6", "#4f6a88")),
    C("lino-yellow", "Linoleum", "Marbled yellow", "Resilient floors", lambda rng: lino(rng, "#e2c06a", "#c39f45")),
    C("rubber-studded", "Rubber flooring", "Studded, black", "Resilient floors", lambda rng: studs(rng, "#2b2c2e")),
    C("rubber-blue", "Rubber flooring", "Studded, blue", "Resilient floors", lambda rng: studs(rng, "#3b5f8f")),
    C("rubber-speckled", "Rubber flooring", "Speckled grey", "Resilient floors",
      lambda rng: speckled(rng, ("#57595c", "#4c4e51"), ["#e9e8e4", "#9c9ea1", "#2f3033"], sizes=((2.5, 3000), (1.4, 6000)), round_=True)),
    C("vinyl-safety", "Safety vinyl", "Grey, quartz grit", "Resilient floors",
      lambda rng: speckled(rng, ("#8c8e90", "#7d7f81"), ["#f0f0ee", "#b8babc", "#4d4f51"], sizes=((1.2, 14000),), soft=0.3)),
    C("epoxy-grey", "Epoxy resin floor", "Light grey, gloss", "Resilient floors", lambda rng: polished(rng, "#b4b6b6", 0.2)),
    C("resin-terrazzo", "Resin terrazzo", "White, glass chip", "Resilient floors",
      lambda rng: speckled(rng, ("#efeeea", "#e5e3de"), ["#9ac4cf", "#d8d4cc", "#6b8f78", "#f7f6f3"], sizes=((5, 700), (2.5, 3000)))),
    C("cork-dark", "Cork", "Smoked", "Resilient floors",
      lambda rng: speckled(rng, ("#6a4a30", "#553a24"), ["#7d5a3c", "#4a321f", "#8f6a48", "#3b2817"], sizes=((4, 5000), (2, 12000)), soft=0.5)),
    C("cork-white", "Cork", "White-washed", "Resilient floors",
      lambda rng: speckled(rng, ("#d8c8b0", "#cbb99f"), ["#e6d9c5", "#bba68a", "#f0e7d8", "#a8916f"], sizes=((4, 5000), (2, 12000)), soft=0.5)),

    # ---- worktops and surfaces
    C("quartz-white", "Quartz composite", "Polished, white", "Surfaces",
      lambda rng: speckled(rng, ("#f1f0ec", "#e9e8e3"), ["#d5d3cd", "#ffffff", "#bdbab3"], sizes=((2, 2500), (1, 6000)), soft=0.4)),
    C("quartz-grey", "Quartz composite", "Concrete grey", "Surfaces",
      lambda rng: speckled(rng, ("#a3a29f", "#959491"), ["#c3c2be", "#7b7a77", "#b2b1ad"], sizes=((2, 3000), (1, 7000)), soft=0.4)),
    C("solid-surface", "Solid surface", "Glacier white", "Surfaces", lambda rng: cloudy(rng, "#f4f4f2", "#ecebe8", scale=2, grain_s=0.01)),
    C("hpl-white", "High-pressure laminate", "White, matt", "Surfaces", lambda rng: paint(rng, "#f0efeb")),
    C("hpl-black", "Fenix laminate", "Nero, super-matt", "Surfaces", lambda rng: paint(rng, "#2a2b2d")),
    C("hpl-green", "High-pressure laminate", "Olive, matt", "Surfaces", lambda rng: paint(rng, "#6d7353")),
    C("recycled-plastic", "Recycled plastic sheet", "Speckled multicolour", "Surfaces",
      lambda rng: speckled(rng, ("#e9e6df", "#dedad2"), ["#2d6fb3", "#e0503b", "#f2c440", "#2f8f5a", "#1f1f1f", "#f08fb0"], sizes=((10, 140), (5, 700), (2.5, 2400)))),
    C("recycled-plastic-blue", "Recycled plastic sheet", "Blue marbled", "Surfaces",
      lambda rng: veined(rng, ("#3a6ea8", "#2c5a8e"), "#d9e4ef", strength=0.8, freqs=((2.5, 2.5, 0.05), (4, 2, 0.02)), cloud_amt=0.2)),
    C("stainless-worktop", "Stainless steel worktop", "Satin, fine scratch", "Surfaces", lambda rng: brushed(rng, "#bfc3c7", light_amt=0.15, direction="h")),
    C("oak-worktop", "Oak worktop", "Full-stave, oiled", "Surfaces", wood("#cca06a", "#94693d", rows=8, joints=1)),

    # ---- roofing
    C("clay-pantile", "Clay pantile", "Natural red", "Roofing", lambda rng: roof_tiles(rng, ["#b0573b", "#9d4b33", "#be6648", "#8f4430"])),
    C("clay-plain-tile", "Clay plain tile", "Weathered brown", "Roofing",
      lambda rng: roof_tiles(rng, ["#8a5a42", "#7a4e3a", "#9a6a50", "#6c4434"], course=N / 9, width=N / 4.5, curve=False)),
    C("slate-roof", "Slate roof", "Welsh, blue-grey", "Roofing",
      lambda rng: roof_tiles(rng, ["#4d535c", "#454b54", "#565c64", "#3f444c"], course=N / 7, width=N / 3.5, curve=False, mortar="#1c1e21")),
    C("concrete-roof-tile", "Concrete roof tile", "Interlocking, grey", "Roofing",
      lambda rng: roof_tiles(rng, ["#6e6f71", "#646567", "#77787a"], course=N / 6, width=N / 4.2)),
    C("timber-shingles", "Cedar shingles", "Natural", "Roofing",
      lambda rng: units(rng, running(N / 6, N / 6, 4, 0.37), "#3a2a1e", ["#b7835c", "#a87650", "#c28e66", "#9a6b48"], tex=0.35, tex_scale=6,
                        face=1 - 0.25 * np.clip(1 - ((coords()[0] % (N / 6)) / (N / 6)) * 4, 0, 1))),
    C("thatch", "Thatch", "Water reed", "Roofing",
      lambda rng: strands(rng, "#6e5a3c", ["#c7a66c", "#b39158", "#d6b984", "#9c7c48"], count=14000, length=(40, 90), width=(1, 2), angle=np.pi / 2, spread=0.1)),
    C("sedum", "Sedum roof", "Mixed planting", "Roofing", sedum),
    C("epdm", "EPDM membrane", "Black", "Roofing", lambda rng: cloudy(rng, "#2e2f31", "#252628", scale=40, octaves=3, grain_s=0.06)),
    C("bitumen-felt", "Mineral felt", "Green slate finish", "Roofing",
      lambda rng: speckled(rng, ("#4f5d4f", "#465346"), ["#6a7a69", "#3a453a", "#7f8c7c"], sizes=((1.6, 16000),), soft=0.4)),

    # ---- landscape
    C("grass", "Lawn", "Fine turf", "Landscape",
      lambda rng: strands(rng, "#3e5a26", ["#6f9a3a", "#5c8a2f", "#82aa48", "#4f7a28", "#9ab85a"], count=22000, length=(10, 22), width=(1, 2), angle=-np.pi / 2, spread=0.35)),
    C("gravel", "Gravel", "Pea shingle", "Landscape",
      lambda rng: gravel(rng, ["#bfae90", "#a08f73", "#d6c8ae", "#8a7a62", "#c9b79a", "#7b6f60"], n=1500)),
    C("gravel-grey", "Gravel", "Grey granite chip", "Landscape",
      lambda rng: gravel(rng, ["#9a9a98", "#80807e", "#b3b2af", "#6a6a69", "#c4c3c0"], n=1900, shadow=0.45)),
    C("cobbles", "Cobbles", "Granite", "Landscape", lambda rng: gravel(rng, ["#8d8b88", "#77756f", "#a19d96", "#6a6864"], n=110, ground="#4a4743", shadow=0.45)),
    C("setts", "Granite setts", "Split, 100 × 100", "Landscape",
      lambda rng: units(rng, running(N / 7, N / 7, 10, 0.5), ("#59544c", "#4c4740"), ["#8f8d89", "#7d7b77", "#a19e98", "#6f6d69"],
                        tex=0.4, tex_scale=20, grain_s=0.15, round_=1.0)),
    C("decking", "Hardwood decking", "Grooved, oiled", "Landscape",
      lambda rng: profile(rng, boards(rng, "#a06c45", "#6d4429", rows=6, joints=1, gap=10, gap_col="#1d1510"), N / 60, "sine", vertical=False, depth=0.06)),
    C("composite-decking", "Composite decking", "Grey", "Landscape",
      lambda rng: boards(rng, "#8b8781", "#6d6963", rows=6, joints=1, gap=10, gap_col="#1d1d1d", contrast=0.1, streaks=0.2)),
    C("permeable-pavers", "Permeable block paving", "Charcoal", "Landscape",
      lambda rng: units(rng, herring(N / 5, N / 10, 12), ("#5b5244", "#4e4639"), ["#56585b", "#4b4d50", "#606265"], tex=0.3, tex_scale=20, grain_s=0.12, bevel=18)),
    C("asphalt", "Asphalt", "Close-graded", "Landscape", asphalt),
    C("resin-bound", "Resin-bound gravel", "Golden", "Landscape",
      lambda rng: gravel(rng, ["#c9a46a", "#b08e58", "#dbbd86", "#9c7a48", "#e3cfa2"], n=4500, ground="#5e4d33", shadow=0.7)),
    C("bark-mulch", "Bark mulch", "Pine", "Landscape",
      lambda rng: strands(rng, "#2e1f15", ["#6b4630", "#5a3a26", "#7d5539", "#4b2f1f", "#8a6343"], count=5000, length=(14, 40), width=(3, 7))),
    C("sand", "Sand", "Washed, fine", "Landscape", lambda rng: speckled(rng, ("#e0cba2", "#d3bc90"), ["#c3a979", "#efe0c0", "#9f8a67"], sizes=((1, 26000),), soft=0.4)),
    C("hoggin", "Self-binding gravel", "Buff", "Landscape",
      lambda rng: speckled(rng, ("#c6aa7c", "#b4986c"), ["#a68a5f", "#d8c29b", "#8a7351", "#e7d5b3"], sizes=((3, 3000), (1.5, 12000)), soft=0.5)),
    C("granite-paving", "Granite paving", "Flamed, silver grey", "Landscape",
      stone_slabs(lambda rng: speckled(rng, ("#a9a8a5", "#9a9996"), ["#3a393b", "#e6e3df", "#6b6a69"], sizes=((2.5, 6000), (1.3, 14000)), soft=0.5),
                  n=2, h=N / 3, offset=0.5, grout="#6d6b67")),
]

LIBRARY_TS = Path(__file__).resolve().parent.parent / "src" / "lib" / "board" / "materialLibrary.ts"
ORIGINAL = 12  # the first entries keep their original seeds, so their files don't change


def seed(i, tid):
    return 1000 + i if i < ORIGINAL else zlib.crc32(tid.encode())


def average(tid):
    a = np.asarray(Image.open(OUT / f"{tid}.webp").convert("RGB"), np.float32).reshape(-1, 3).mean(0)
    return "#%02x%02x%02x" % tuple(int(v) for v in a)


def thumb(tid):
    """A 96 px copy for the library picker, so browsing it doesn't load every full texture."""
    (OUT / "thumbs").mkdir(exist_ok=True)
    Image.open(OUT / f"{tid}.webp").convert("RGB").resize((96, 96), Image.LANCZOS).save(OUT / "thumbs" / f"{tid}.webp", "WEBP", quality=80, method=6)


def write_library():
    """src/lib/board/materialLibrary.ts: every catalogue entry, with its texture's average colour for tags."""
    cats = list(dict.fromkeys(c[3] for c in CATALOGUE))
    q = lambda s: '"' + s.replace('"', '\\"') + '"'
    lines = [
        "// Generated by scripts/make-textures.py from its CATALOGUE: edit the catalogue there and re-run it, not this file.",
        'import type { Material } from "./types";',
        "",
        "export type LibraryMaterial = Omit<Material, \"code\"> & { category: string };",
        "",
        f"export const MATERIAL_CATEGORIES = [{', '.join(q(c) for c in cats)}] as const;",
        "",
        "/** Every material comes with a texture in public/textures; its color is that texture's average, used to fill its tags. */",
        "export const MATERIAL_LIBRARY: LibraryMaterial[] = [",
    ]
    for tid, name, finish, cat, _ in CATALOGUE:
        lines.append(f"  {{ name: {q(name)}, finish: {q(finish)}, color: \"{average(tid)}\", texture: \"{tid}\", category: {q(cat)} }},")
    lines += ["];", ""]
    LIBRARY_TS.write_text("\n".join(lines))
    print(f"{len(CATALOGUE)} materials written to {LIBRARY_TS.relative_to(LIBRARY_TS.parents[3])}")


if __name__ == "__main__":
    # python3 scripts/make-textures.py            draws every texture that is missing, then writes the library
    # python3 scripts/make-textures.py --all      draws them all again
    # python3 scripts/make-textures.py oak cork   draws just these
    args = sys.argv[1:]
    ids = [c[0] for c in CATALOGUE]
    assert len(set(ids)) == len(ids), "texture ids must be unique"
    names = [(c[1], c[2]) for c in CATALOGUE]
    assert len(set(names)) == len(names), "two materials share a name and finish"
    want = set(ids) if "--all" in args else {a for a in args if not a.startswith("-")} or {t for t in ids if not (OUT / f"{t}.webp").exists()}
    for i, (tid, _, _, _, draw) in enumerate(CATALOGUE):
        if tid in want:
            save(tid, draw(np.random.default_rng(seed(i, tid))))
        if tid in want or not (OUT / "thumbs" / f"{tid}.webp").exists():
            thumb(tid)
    write_library()

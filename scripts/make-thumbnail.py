#!/usr/bin/env python3
"""Diptych thumbnail: color → mono, with BLEEDFRAME wordmark."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
SRC_FULL = ROOT / "review-shots-dec12" / "hero-full.png"
SRC_MONO = ROOT / "review-shots-dec12" / "hero-mono.png"
OUT_DIR = ROOT.parent
OUT_HD = OUT_DIR / "thumbnail-1920x1080.png"
OUT_HD720 = OUT_DIR / "thumbnail-1280x720.png"

W, H = 1920, 1080
HALF = W // 2


def font(size, bold=True):
    candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf" if bold else "/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf",
        "/usr/share/fonts/truetype/liberation2/LiberationSerif-Bold.ttf",
    ]
    for p in candidates:
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def crop_center(im, tw, th):
    im = im.convert("RGB")
    scale = max(tw / im.width, th / im.height)
    nw, nh = int(im.width * scale), int(im.height * scale)
    im = im.resize((nw, nh), Image.Resampling.LANCZOS)
    x = (nw - tw) // 2
    y = max(0, (nh - th) // 2 - 20)
    return im.crop((x, y, x + tw, y + th))


def main():
    left = crop_center(Image.open(SRC_FULL), HALF, H)
    right = crop_center(Image.open(SRC_MONO), W - HALF, H)
    canvas = Image.new("RGB", (W, H), (14, 11, 8))
    canvas.paste(left, (0, 0))
    canvas.paste(right, (HALF, 0))

    # Gold split + slight tear shadow
    draw = ImageDraw.Draw(canvas, "RGBA")
    draw.rectangle([HALF - 5, 0, HALF + 4, H], fill=(20, 14, 10, 220))
    draw.rectangle([HALF - 2, 0, HALF + 1, H], fill=(212, 168, 74, 255))

    # Top/bottom scrims so type reads at small size
    for y in range(0, 210):
        a = int(210 * (1 - y / 210) * 0.92)
        draw.rectangle([0, y, W, y + 1], fill=(10, 8, 6, a))
    for i, y in enumerate(range(H - 160, H)):
        a = int(200 * (i / 160) * 0.9)
        draw.rectangle([0, y, W, y + 1], fill=(10, 8, 6, a))

    title = "BLEEDFRAME"
    tag = "Steal a color. The world forgets it."
    tf = font(118, True)
    sf = font(36, False)
    # shadow
    bbox = draw.textbbox((0, 0), title, font=tf)
    tw = bbox[2] - bbox[0]
    tx = (W - tw) // 2
    ty = 36
    draw.text((tx + 3, ty + 3), title, font=tf, fill=(0, 0, 0, 180))
    draw.text((tx, ty), title, font=tf, fill=(240, 230, 208, 255))
    sb = draw.textbbox((0, 0), tag, font=sf)
    sw = sb[2] - sb[0]
    draw.text(((W - sw) // 2, ty + 128), tag, font=sf, fill=(212, 168, 74, 255))

    # Small labels on each half
    lf = font(22, True)
    draw.text((36, H - 56), "COLOR", font=lf, fill=(226, 70, 55, 255))
    rb = draw.textbbox((0, 0), "FORGOTTEN", font=lf)
    draw.text((W - 36 - (rb[2] - rb[0]), H - 56), "FORGOTTEN", font=lf, fill=(200, 196, 188, 255))

    canvas = canvas.convert("RGB")
    canvas.save(OUT_HD, "PNG", optimize=True)
    canvas.resize((1280, 720), Image.Resampling.LANCZOS).save(OUT_HD720, "PNG", optimize=True)
    print(f"wrote {OUT_HD} {canvas.size}")
    print(f"wrote {OUT_HD720} (1280, 720)")


if __name__ == "__main__":
    main()

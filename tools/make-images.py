#!/usr/bin/env python3
"""Regenerate the app icons and the link-preview image.

Needs Python 3 with Pillow (pip install pillow). Run from the repo root:
    python3 tools/make-images.py
Writes icons/icon-192.png, icons/icon-512.png, icons/icon-maskable-512.png,
icons/apple-touch-icon.png and og-image.png. The drawing matches icons/icon.svg.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
TEAL = (15, 118, 110)
TEAL_DARK = (17, 94, 89)
SOFT = (230, 244, 242)
WHITE = (255, 255, 255)

# Receipt outline on a 32x32 grid (same as icons/icon.svg).
RECEIPT = [(9, 7), (23, 7), (23, 25), (20, 23), (18, 25), (16, 23), (14, 25), (12, 23), (9, 25)]
LINES = [(12, 11, 20), (12, 14.5, 20), (12, 18, 17)]


def draw_receipt(d, ox, oy, s):
    d.polygon([(ox + x * s, oy + y * s) for x, y in RECEIPT], fill=WHITE)
    w = max(1, round(1.4 * s))
    for x1, y, x2 in LINES:
        d.line([(ox + x1 * s, oy + y * s), (ox + x2 * s, oy + y * s)], fill=TEAL, width=w)


def icon(size, rounded):
    big = size * 4  # draw large, then shrink for smooth edges
    img = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if rounded:
        d.rounded_rectangle([0, 0, big - 1, big - 1], radius=round(big * 7 / 32), fill=TEAL)
        s = big / 32
        draw_receipt(d, 0, 0, s)
    else:
        # Full-bleed square; receipt kept inside the centre safe zone for maskable icons.
        d.rectangle([0, 0, big, big], fill=TEAL)
        s = big / 32 * 0.8
        off = (big - 32 * s) / 2
        draw_receipt(d, off, off, s)
    return img.resize((size, size), Image.LANCZOS)


def font(bold, size):
    name = 'DejaVuSans-Bold.ttf' if bold else 'DejaVuSans.ttf'
    for base in ('/usr/share/fonts/truetype/dejavu/', '/Library/Fonts/', 'C:/Windows/Fonts/'):
        try:
            return ImageFont.truetype(base + name, size)
        except OSError:
            pass
    return ImageFont.load_default()


def og_image():
    w, h = 1200, 630
    img = Image.new('RGB', (w, h), TEAL)
    d = ImageDraw.Draw(img)
    d.rectangle([0, h - 18, w, h], fill=TEAL_DARK)
    # Big receipt on the right.
    d.rounded_rectangle([780, 95, 1120, 535], radius=40, fill=TEAL_DARK)
    draw_receipt(d, 670, 38, 17.5)
    d.text((80, 150), 'Receipt Box', font=font(True, 92), fill=WHITE)
    d.text((84, 275), 'Snap receipts. Log miles.', font=font(False, 46), fill=SOFT)
    d.text((84, 335), 'Tax time, sorted.', font=font(False, 46), fill=SOFT)
    d.text((84, 450), 'Free  ·  No account  ·  Stays on your phone', font=font(False, 30), fill=WHITE)
    return img


def main():
    icons = ROOT / 'icons'
    icons.mkdir(exist_ok=True)
    icon(192, True).save(icons / 'icon-192.png', optimize=True)
    icon(512, True).save(icons / 'icon-512.png', optimize=True)
    icon(512, False).save(icons / 'icon-maskable-512.png', optimize=True)
    icon(180, False).convert('RGB').save(icons / 'apple-touch-icon.png', optimize=True)
    og_image().save(ROOT / 'og-image.png', optimize=True)
    print('done')


if __name__ == '__main__':
    main()

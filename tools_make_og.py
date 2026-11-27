#!/usr/bin/env python3
"""Compose the 1200x630 social share card + favicons. Run after a brand change."""
from PIL import Image, ImageDraw, ImageFont
import pathlib, math

ROOT = pathlib.Path(__file__).parent
F = ROOT / "_fonts-ttf"
OUT = ROOT / "assets" / "brand"
OUT.mkdir(parents=True, exist_ok=True)

W, H = 1200, 630
BG   = (8, 9, 12)
INK  = (242, 245, 249)
MUT  = (122, 132, 148)
BR   = (59, 107, 255)

img = Image.new("RGB", (W, H), BG)
d = ImageDraw.Draw(img, "RGBA")

# soft alpine glow, top right
for i in range(300, 0, -4):
    a = int(11 * (1 - i / 300) ** 2)
    d.ellipse([W - 400 - i, -360 - i, W + 300 + i, 210 + i], fill=(59, 107, 255, a))
for i in range(240, 0, -4):
    a = int(6 * (1 - i / 240) ** 2)
    d.ellipse([W - 120 - i, 60 - i, W + 380 + i, 470 + i], fill=(167, 139, 250, a))

def font(name, size):
    return ImageFont.truetype(str(F / name), size)

f_mark  = font("Instrument-Sans-700.ttf", 34)
f_mark2 = font("Instrument-Sans-500.ttf", 34)
f_head  = font("Instrument-Sans-700.ttf", 68)
f_sub   = font("Inter-400.ttf", 27)
f_meta  = font("Instrument-Sans-500.ttf", 21)

PAD = 72

# --- logo mark: the same two-peak geometry as the site, scaled ---
def peak(dx, dy, s, fill):
    pts = [(1.8, 27), (11.5, 6.2), (21.2, 27)]
    d.polygon([(dx + x * s, dy + y * s) for x, y in pts], fill=fill)

S = 1.45
mx, my = PAD, PAD - 4
d.polygon([(mx + x * S, my + y * S) for x, y in
           [(14.6, 27), (22.4, 10.2), (30.2, 27)]], fill=(38, 92, 190))
peak(mx, my, S, (59, 107, 255))
d.polygon([(mx + x * S, my + y * S) for x, y in
           [(11.5, 6.2), (15.5, 14.8), (13.3, 13.3), (11.4, 14.6), (9.5, 13.2), (7.5, 14.9)]],
          fill=(234, 242, 255))

tx = mx + 32 * S + 14
d.text((tx, my + 6), "Peak", font=f_mark, fill=INK)
wpeak = d.textlength("Peak", font=f_mark)
d.text((tx + wpeak + 7, my + 6), "Media", font=f_mark2, fill=MUT)

# --- headline ---
lines = ["Meta and Google will both", "take credit for the same sale."]
y = 214
for i, ln in enumerate(lines):
    d.text((PAD, y), ln, font=f_head, fill=INK if i == 0 else (124, 156, 255))
    y += 84

# --- subhead ---
d.text((PAD, y + 26),
       "We run both accounts against one blended number,",
       font=f_sub, fill=(174, 183, 196))
d.text((PAD, y + 64),
       "and hand you the dashboard we make decisions from.",
       font=f_sub, fill=(174, 183, 196))

# --- bottom rule + meta row ---
by = H - 96
d.line([PAD, by, W - PAD, by], fill=(255, 255, 255, 26), width=1)
d.line([PAD, by, PAD + 58, by], fill=BR, width=2)
d.text((PAD, by + 26), "PERFORMANCE MARKETING", font=f_meta, fill=MUT)
w1 = d.textlength("PERFORMANCE MARKETING", font=f_meta)
d.text((PAD + w1 + 18, by + 26), "·", font=f_meta, fill=(70, 78, 92))
d.text((PAD + w1 + 34, by + 26), "MINNEAPOLIS, MN", font=f_meta, fill=MUT)
right = "peakmediausa.com"
rw = d.textlength(right, font=f_meta)
d.text((W - PAD - rw, by + 26), right, font=f_meta, fill=(110, 149, 255))

img.save(OUT / "og.png", "PNG", optimize=True)
print(f"og.png            {W}x{H}  {(OUT/'og.png').stat().st_size/1024:.0f} KB")

# --- apple touch icon: the mark on brand ground ---
N = 180
ic = Image.new("RGB", (N, N), (11, 14, 20))
di = ImageDraw.Draw(ic)
s2 = N / 32 * 0.78
ox, oy = (N - 32 * s2) / 2, (N - 32 * s2) / 2 + 2
di.polygon([(ox + x * s2, oy + y * s2) for x, y in
            [(14.6, 27), (22.4, 10.2), (30.2, 27)]], fill=(38, 92, 190))
di.polygon([(ox + x * s2, oy + y * s2) for x, y in
            [(1.8, 27), (11.5, 6.2), (21.2, 27)]], fill=(59, 107, 255))
di.polygon([(ox + x * s2, oy + y * s2) for x, y in
            [(11.5, 6.2), (15.5, 14.8), (13.3, 13.3), (11.4, 14.6), (9.5, 13.2), (7.5, 14.9)]],
           fill=(234, 242, 255))
ic.save(OUT / "apple-touch-icon.png", "PNG", optimize=True)
print(f"apple-touch-icon  {N}x{N}  {(OUT/'apple-touch-icon.png').stat().st_size/1024:.0f} KB")

# --- svg favicon (sharp at every size) ---
(OUT / "favicon.svg").write_text('''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
<rect width="32" height="32" rx="7" fill="#0B0E14"/>
<g transform="translate(2.6 2.2) scale(.835)">
<path d="M14.6 27 22.4 10.2 30.2 27Z" fill="#265CBE"/>
<path d="M1.8 27 11.5 6.2 21.2 27Z" fill="#3B6BFF"/>
<path d="M11.5 6.2 15.5 14.8 13.3 13.3 11.4 14.6 9.5 13.2 7.5 14.9Z" fill="#EAF2FF"/>
</g></svg>''')
print("favicon.svg       written")

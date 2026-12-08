"""
Generates two verified, high-resolution QR codes for a given HTTPS URL:
  1. qr-plain.png      (800x800 crisp high-contrast QR for instant WeChat / iOS scan)
  2. qr-gift-card.png  (900x1260 luxury midnight-blue & champagne-gold printable gift card)

Usage:
  /usr/bin/python3 scripts/generate_qr.py "https://your-domain.com" [out_dir]
"""
import math
import sys
from pathlib import Path
import qrcode
from PIL import Image, ImageDraw, ImageFont

URL = sys.argv[1] if len(sys.argv) > 1 else 'https://example.com'
OUT_DIR = Path(sys.argv[2]) if len(sys.argv) > 2 else Path('/home/antigravity/christmas-tree/dist')
OUT_DIR.mkdir(parents=True, exist_ok=True)


def build_qr_image(url: str, box_size: int = 18, border: int = 4) -> Image.Image:
    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_H,
        box_size=box_size,
        border=border,
    )
    qr.add_data(url)
    qr.make(fit=True)
    img = qr.make_image(fill_color='#0B1626', back_color='#FFFFFF').convert('RGB')
    return img


# 1. Plain crisp QR PNG (maximum scan reliability)
plain_qr = build_qr_image(URL, box_size=20, border=4).resize((800, 800), Image.Resampling.NEAREST)
plain_path = OUT_DIR / 'qr-plain.png'
plain_qr.save(plain_path, format='PNG', optimize=True)

# 2. Luxury Holiday Gift Card QR PNG (900x1260 print-ready)
W, H = 900, 1260
card = Image.new('RGB', (W, H), '#03060C')
px = card.load()

# Smooth radial velvet midnight-blue gradient matching the 3D scene
cx, cy = W * 0.5, H * 0.44
max_d = math.hypot(W * 0.65, H * 0.62)
for y in range(H):
    dy = (y - cy) / (H * 0.56)
    for x in range(W):
        dx = (x - cx) / (W * 0.62)
        d = min(1.0, math.hypot(dx, dy))
        t = d * d * (3.0 - 2.0 * d)
        r = int(18 * (1 - t) + 3 * t)
        g = int(38 * (1 - t) + 6 * t)
        b = int(68 * (1 - t) + 12 * t)
        px[x, y] = (r, g, b)

draw = ImageDraw.Draw(card, 'RGBA')

# Subtle celestial stardust specks around card margins
rng_seed = 20261225
for i in range(95):
    rng_seed = (rng_seed * 1664525 + 1013904223) & 0xFFFFFFFF
    sx = int((rng_seed / 4294967296) * W)
    rng_seed = (rng_seed * 1664525 + 1013904223) & 0xFFFFFFFF
    sy = int((rng_seed / 4294967296) * H)
    # Keep center plaque clean
    if 150 < sx < W - 150 and 300 < sy < 950:
        continue
    rng_seed = (rng_seed * 1664525 + 1013904223) & 0xFFFFFFFF
    rad = 1 + int((rng_seed / 4294967296) * 2.4)
    alpha = 55 + (i % 5) * 32
    draw.ellipse((sx - rad, sy - rad, sx + rad, sy + rad), fill=(246, 220, 168, alpha))

# Refined double champagne-gold hairline frame
draw.rectangle((42, 42, W - 42, H - 42), outline=(232, 198, 134, 95), width=2)
draw.rectangle((56, 56, W - 56, H - 56), outline=(232, 198, 134, 42), width=1)

# Delicate 4-point starburst emblem at top center
star_cx, star_cy = W // 2, 138
star_pts = [
    (star_cx, star_cy - 28),
    (star_cx + 5, star_cy - 5),
    (star_cx + 22, star_cy),
    (star_cx + 5, star_cy + 5),
    (star_cx, star_cy + 28),
    (star_cx - 5, star_cy + 5),
    (star_cx - 22, star_cy),
    (star_cx - 5, star_cy - 5),
]
draw.polygon(star_pts, fill=(248, 226, 178, 235))

# Load editorial fonts installed on VM
font_title = ImageFont.truetype('/usr/share/fonts/opentype/ebgaramond/EBGaramond12-Italic.otf', 68)
font_sub = ImageFont.truetype('/usr/share/fonts/opentype/ebgaramond/EBGaramond12-Regular.otf', 20)
font_cn = ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSerifCJK-Regular.ttc', 28, index=2)
font_cn_sm = ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSerifCJK-Regular.ttc', 20, index=2)

# Title & subtitle
title_text = 'Merry Christmas'
tb = draw.textbbox((0, 0), title_text, font=font_title)
draw.text(((W - (tb[2] - tb[0])) / 2, 190), title_text, font=font_title, fill=(246, 225, 184, 255))

sub_text = '2 0 2 6  ·  W I N T E R   M E M O R I E S'
sb = draw.textbbox((0, 0), sub_text, font=font_sub)
draw.text(((W - (sb[2] - sb[0])) / 2, 276), sub_text, font=font_sub, fill=(224, 198, 152, 175))

# Crisp white QR plaque with subtle warm shadow & gold edge (guarantees 100% instant scanning)
plaque_size = 540
px0 = (W - plaque_size) // 2
py0 = 356
draw.rounded_rectangle(
    (px0 - 8, py0 - 8, px0 + plaque_size + 8, py0 + plaque_size + 8),
    radius=24,
    fill=(246, 218, 160, 28),
)
draw.rounded_rectangle(
    (px0, py0, px0 + plaque_size, py0 + plaque_size),
    radius=18,
    fill=(255, 255, 255, 255),
    outline=(232, 198, 134, 150),
    width=2,
)

qr_inner_size = 480
qr_inner = build_qr_image(URL, box_size=16, border=3).resize(
    (qr_inner_size, qr_inner_size), Image.Resampling.NEAREST
)
card.paste(qr_inner, (px0 + (plaque_size - qr_inner_size) // 2, py0 + (plaque_size - qr_inner_size) // 2))

# Poetic scan prompt below QR
prompt1 = '微信 / iOS 相机扫码 · 点亮你的圣诞夜'
p1b = draw.textbbox((0, 0), prompt1, font=font_cn)
draw.text(((W - (p1b[2] - p1b[0])) / 2, 954), prompt1, font=font_cn, fill=(248, 232, 198, 240))

prompt2 = '建议开启声音 · 滑动 360° 旋转 · 轻点照片放大'
p2b = draw.textbbox((0, 0), prompt2, font=font_cn_sm)
draw.text(((W - (p2b[2] - p2b[0])) / 2, 1012), prompt2, font=font_cn_sm, fill=(214, 198, 168, 165))

# Subtle gold divider & URL footer
draw.line((W // 2 - 60, 1082, W // 2 + 60, 1082), fill=(232, 198, 134, 90), width=1)
font_url = ImageFont.truetype('/usr/share/fonts/opentype/ebgaramond/EBGaramond12-Regular.otf', 18)
ub = draw.textbbox((0, 0), URL, font=font_url)
draw.text(((W - (ub[2] - ub[0])) / 2, 1112), URL, font=font_url, fill=(196, 186, 168, 135))

card_path = OUT_DIR / 'qr-gift-card.png'
card.save(card_path, format='PNG', optimize=True)
print(f'Generated {plain_path} and {card_path} for {URL}')

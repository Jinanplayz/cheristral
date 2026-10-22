"""STEMFEST registration reel: 1080x1920, 30 fps, for Instagram.

Composites the two screen recordings and the poster into one timeline: speed ramps,
camera moves, privacy blur on the email and phone fields, tap ripples, highlight boxes,
word-synced captions and step labels. Frames are piped to ffmpeg; the voiceover, music
and sound effects are mixed and loudness-normalised in a second ffmpeg pass.

    python render.py                 full render -> out/stemfest-register.mp4
    python render.py --preview a b   only seconds a..b, as JPEG stills every 0.25 s, for checking

Inputs (paths below): 60 fps CFR copies of the recordings (work/clip1.mp4, work/clip2.mp4),
work/blur.json from track.py, work/poster.webp, and audio/ from eleven.mjs.
"""
import json
import math
import os
import subprocess
import sys

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
AUDIO = os.path.join(HERE, 'audio')
OUT = os.path.join(HERE, 'out')
WORK = os.environ.get('STEMFEST_WORK') or os.path.join(HERE, 'work')
FFMPEG = os.environ.get('FFMPEG', 'ffmpeg')

W, H, FPS = 1080, 1920, 30
# --4x5 renders the Instagram feed-post version (1080x1350) instead of the 9:16 reel. Feed posts have
# no Reels buttons over the video, so captions and step labels sit nearer the edges there.
POST = '--4x5' in sys.argv
if POST:
    H = 1350
CAPTION_Y = 1220 if POST else 1300
STEP_Y = 36 if POST else 165


def pick(reel, post):
    """The 9:16 or the 4:5 value of a layout setting."""
    return post if POST else reel
SRC_FPS = 60
SRC_TOP = 100  # the phone status bar (with the screen recorder's timer) is never shown

YELLOW = (255, 216, 77)
TEAL = (20, 184, 166)
INK = (10, 14, 32)
CAPTION_ALPHA = 0.85  # captions and step labels stay a little see-through
STEP_ALPHA = 0.7

FONT_BLACK = 'C:/Windows/Fonts/seguibl.ttf'
FONT_BOLD = 'C:/Windows/Fonts/segoeuib.ttf'


def clamp01(x):
    return 0.0 if x < 0 else 1.0 if x > 1 else x


def ease(x):
    x = clamp01(x)
    return x * x * (3 - 2 * x)


def ease_out_back(x):
    x = clamp01(x)
    c = 1.6
    return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2


# ---------------------------------------------------------------- drawing helpers

def blit(dst, rgba, x, y, alpha=1.0):
    """Alpha-composite an RGBA (RGB order) array onto a BGR frame at integer (x, y)."""
    if alpha <= 0:
        return
    h, w = rgba.shape[:2]
    x, y = int(round(x)), int(round(y))
    x0, y0, x1, y1 = max(x, 0), max(y, 0), min(x + w, dst.shape[1]), min(y + h, dst.shape[0])
    if x0 >= x1 or y0 >= y1:
        return
    src = rgba[y0 - y:y1 - y, x0 - x:x1 - x]
    a = src[..., 3:4].astype(np.float32) * (alpha / 255.0)
    region = dst[y0:y1, x0:x1].astype(np.float32)
    dst[y0:y1, x0:x1] = (src[..., 2::-1].astype(np.float32) * a + region * (1 - a)).astype(np.uint8)


def blit_scaled(dst, rgba, cx, cy, scale, alpha=1.0):
    if scale <= 0.01:
        return
    img = rgba if abs(scale - 1) < 1e-3 else cv2.resize(
        rgba, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA if scale < 1 else cv2.INTER_LINEAR)
    blit(dst, img, cx - img.shape[1] / 2, cy - img.shape[0] / 2, alpha)


def to_np(im):
    return np.array(im, dtype=np.uint8)


def pill(text_parts, font, pad_x, pad_y, bg, radius, max_w=None):
    """Rounded pill with coloured runs of text: text_parts = [(text, rgb), ...]."""
    widths = [font.getlength(t) for t, _ in text_parts]
    asc, desc = font.getmetrics()
    tw = sum(widths)
    w = int(tw + 2 * pad_x)
    h = int(asc + desc + 2 * pad_y)
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([0, 0, w - 1, h - 1], radius=radius, fill=bg)
    x = pad_x
    for (t, col), tw_ in zip(text_parts, widths):
        d.text((x, pad_y), t, font=font, fill=col)
        x += tw_
    return to_np(im)


def rounded_outline(w, h, color, thickness=7, radius=22, glow=True, margin=18):
    im = Image.new('RGBA', (w + 2 * margin, h + 2 * margin), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    box = [margin, margin, margin + w, margin + h]
    if glow:
        g = Image.new('RGBA', im.size, (0, 0, 0, 0))
        ImageDraw.Draw(g).rounded_rectangle(box, radius=radius, outline=color + (200,), width=thickness + 8)
        im = Image.alpha_composite(im, g.filter(ImageFilter.GaussianBlur(9)))
        d = ImageDraw.Draw(im)
    d.rounded_rectangle(box, radius=radius, outline=color + (255,), width=thickness)
    return to_np(im), margin


def draw_highlight(dst, x0, y0, x1, y1, p_in, p_out, color=YELLOW):
    """Glowing rounded outline around an output-space rectangle; p_in/p_out in 0..1."""
    if p_in <= 0 or p_out >= 1:
        return
    s = 0.86 + 0.14 * ease_out_back(p_in)
    w, h = int((x1 - x0) * s), int((y1 - y0) * s)
    if w < 4 or h < 4:
        return
    img, m = rounded_outline(w, h, color)
    blit(dst, img, (x0 + x1) / 2 - w / 2 - m, (y0 + y1) / 2 - h / 2 - m, ease(p_in) * (1 - ease(p_out)))


def draw_ripple(dst, x, y, p):
    """Tap indicator: a soft white dot with an expanding ring, p in 0..1."""
    if not 0 <= p <= 1:
        return
    r = 120
    x, y = int(x), int(y)
    x0, y0 = max(x - r, 0), max(y - r, 0)
    x1, y1 = min(x + r, dst.shape[1]), min(y + r, dst.shape[0])
    if x0 >= x1 or y0 >= y1:
        return
    roi = dst[y0:y1, x0:x1]
    over = roi.copy()
    mask = np.zeros(roi.shape[:2], np.float32)
    cx, cy = x - x0, y - y0
    dot_a = 0.55 * (1 - ease(max(0, (p - 0.35) / 0.65)))
    cv2.circle(mask, (cx, cy), int(34 + 6 * ease(p)), dot_a, -1, cv2.LINE_AA)
    ring = np.zeros_like(mask)
    cv2.circle(ring, (cx, cy), int(40 + 72 * ease(p)), 0.95 * (1 - p), 7, cv2.LINE_AA)
    a = np.maximum(mask, ring)[..., None]
    over[:] = 255
    roi[:] = (over * a + roi * (1 - a)).astype(np.uint8)


# ---------------------------------------------------------------- sources

class Source:
    """Frames of one 60 fps recording, read forward where possible, with privacy blur applied."""

    def __init__(self, clip, blur):
        self.cap = cv2.VideoCapture(os.path.join(WORK, f'clip{clip}.mp4'))
        self.n = int(self.cap.get(cv2.CAP_PROP_FRAME_COUNT))
        self.blur = blur.get(str(clip), {})
        self.pos = -1
        self.raw = None
        self.cache = {}

    def get(self, t):
        idx = min(max(int(round(t * SRC_FPS)), 0), self.n - 1)
        if idx in self.cache:
            return self.cache[idx]
        if not (self.pos < idx <= self.pos + 90):
            self.cap.set(cv2.CAP_PROP_POS_FRAMES, idx)
            self.pos = idx - 1
        while self.pos < idx:
            ok, f = self.cap.read()
            if not ok:
                break
            self.pos += 1
            self.raw = f
        frame = self.raw.copy()
        for x0, y0, x1, y1 in self.blur.get(str(idx), []):
            x0, y0, x1, y1 = max(x0 - 14, 0), max(y0 - 12, 0), min(x1 + 14, frame.shape[1]), min(y1 + 12, frame.shape[0])
            if x1 - x0 >= 4 and y1 - y0 >= 4:
                mosaic(frame, x0, y0, x1, y1)
        # the system navigation band (with the gesture pill) at the very bottom, painted out in the page colour
        bg = np.median(frame[2322, 300:780], axis=0)
        frame[2328:] = bg
        self.cache = {idx: (frame, bg)}
        return frame, bg


# ---------------------------------------------------------------- scenes

class Scene:
    """A shot from one recording: time remapping, camera, and overlays tied to the page."""

    min_top = SRC_TOP

    def __init__(self, name, dur, clip, segs, cam, taps=(), boxes=(), chips=()):
        self.name, self.dur, self.clip = name, dur, clip
        self.segs = segs          # [(t0, t1, s0, s1)] scene time -> source time, linear
        self.cam = cam            # [(t, cx, top, zoom)] eased between keys
        self.taps = taps          # [(t, sx, sy)] source-space point
        self.boxes = boxes        # [(t0, t1, (sx0, sy0, sx1, sy1))] source-space rectangle
        self.chips = chips        # [(t0, t1, rgba, cx, cy)] output-space
        self.src = None

    def src_time(self, t):
        for t0, t1, s0, s1 in self.segs:
            if t < t1 or (t0, t1, s0, s1) == self.segs[-1]:
                if t < t0:
                    return s0
                return s0 + (t - t0) * (s1 - s0) / (t1 - t0)
        return self.segs[-1][3]

    def camera(self, t):
        keys = self.cam
        if t <= keys[0][0]:
            k = keys[0]
            return k[1], k[2], k[3]
        for a, b in zip(keys, keys[1:]):
            if t <= b[0]:
                e = ease((t - a[0]) / (b[0] - a[0]))
                return tuple(a[i] + (b[i] - a[i]) * e for i in (1, 2, 3))
        k = keys[-1]
        return k[1], k[2], k[3]

    def source_frame(self, t, blur):
        if self.src is None:
            self.src = Source(self.clip, blur)
        return self.src.get(self.src_time(t))

    def frame(self, t, blur):
        img, bg = self.source_frame(t, blur)
        cx, top, z = self.camera(t)
        vw, vh = W / z, H / z
        left = min(max(cx - vw / 2, 0), img.shape[1] - vw)
        top = max(top, self.min_top)
        if abs(z - 1) < 1e-3:
            left, top = round(left), round(top)
        M = np.float32([[z, 0, -left * z], [0, z, -top * z]])
        out = cv2.warpAffine(img, M, (W, H), flags=cv2.INTER_CUBIC if z > 1.001 else cv2.INTER_LINEAR,
                             borderMode=cv2.BORDER_CONSTANT, borderValue=tuple(float(v) for v in bg))

        def to_out(sx, sy):
            return (sx - left) * z, (sy - top) * z

        for t0, t1, (sx0, sy0, sx1, sy1) in self.boxes:
            if t0 <= t <= t1 + 0.3:
                x0, y0 = to_out(sx0, sy0)
                x1, y1 = to_out(sx1, sy1)
                draw_highlight(out, x0, y0, x1, y1, (t - t0) / 0.3, (t - t1) / 0.3)
        for tt, sx, sy in self.taps:
            if tt <= t <= tt + 0.6:
                draw_ripple(out, *to_out(sx, sy), (t - tt) / 0.6)
        for t0, t1, img_, ccx, ccy in self.chips:
            if t0 <= t <= t1 + 0.25:
                p_in = clamp01((t - t0) / 0.28)
                p_out = clamp01((t - t1) / 0.25)
                blit_scaled(out, img_, ccx, ccy, 0.6 + 0.4 * ease_out_back(p_in), ease(p_in) * (1 - p_out))
        return out


class StillScene(Scene):
    """A screenshot (or a stitched pair) treated as a page: camera moves, taps and highlights, no time."""

    min_top = 0

    def __init__(self, name, dur, image, bg, cam, taps=(), boxes=()):
        super().__init__(name, dur, None, [(0, dur, 0, 0)], cam, taps, boxes)
        self.image, self.bg = image, bg

    def source_frame(self, t, blur):
        return self.image, self.bg


def mosaic(img, x0, y0, x1, y1):
    """Pixelate then soften a region so text in it cannot be read."""
    x0, y0, x1, y1 = max(int(x0), 0), max(int(y0), 0), min(int(x1), img.shape[1]), min(int(y1), img.shape[0])
    roi = img[y0:y1, x0:x1]
    small = cv2.resize(roi, (max(1, (x1 - x0) // 16), max(1, (y1 - y0) // 16)), interpolation=cv2.INTER_AREA)
    img[y0:y1, x0:x1] = cv2.GaussianBlur(cv2.resize(small, (x1 - x0, y1 - y0), interpolation=cv2.INTER_LINEAR), (0, 0), 6)


# Payment screenshots: positions below are read off the screenshots at 722 px wide and scaled to 1080.
PAY_REF_W = 722


def load_shot(name):
    for ext in ('png', 'jpg', 'jpeg', 'webp'):
        p = os.path.join(WORK, f'{name}.{ext}')
        if os.path.exists(p):
            img = cv2.imread(p, cv2.IMREAD_COLOR)
            if img is None:  # webp via Pillow
                img = cv2.cvtColor(np.array(Image.open(p).convert('RGB')), cv2.COLOR_RGB2BGR)
            k = W / img.shape[1]
            return cv2.resize(img, (W, round(img.shape[0] * k)), interpolation=cv2.INTER_LANCZOS4 if k > 1 else cv2.INTER_AREA)
    raise FileNotFoundError(f'{name}.png/.jpg/.webp not found in {WORK}')


def payment_pages():
    """(page 1, its bg) and (pages 2+3 stitched into one scrollable page, its bg, y offset of page 3)."""
    k = W / PAY_REF_W
    p1, p2, p3 = load_shot('pay1'), load_shot('pay2'), load_shot('pay3')
    bg1 = np.median(p1[round(1500 * k), 300:780], axis=0)
    p1[round(1555 * k):] = bg1  # gesture pill
    # the bKash number on page 3 is the same personal phone number as in the recordings
    mosaic(p3, 88 * k, 1256 * k, 290 * k, 1306 * k)
    # page 3 is page 2 scrolled down: find by how much, from the emergency-contacts rows they share
    g2, g3 = cv2.cvtColor(p2, cv2.COLOR_BGR2GRAY), cv2.cvtColor(p3, cv2.COLOR_BGR2GRAY)
    a, b = round(1000 * k), round(1250 * k)
    _, score, _, loc = cv2.minMaxLoc(cv2.matchTemplate(g3, g2[a:b], cv2.TM_CCOEFF_NORMED))
    d = a - loc[1]
    print(f'payment pages: page 3 is page 2 scrolled by {d} px (match {score:.3f})')
    top2, cut = round(84 * k), round(1300 * k)  # below page 2's status bar; above its (empty) payment form
    page = np.vstack([p2[top2:cut], p3[cut - d:round(1540 * k)]])
    bg2 = np.median(p3[round(1500 * k), 300:780], axis=0)
    return (p1, bg1), (page, bg2, d - top2)


class PosterScene:
    """The poster on a blurred copy of itself, with a slow push-in and highlight rings."""

    CARD_W = pick(860, 820)
    CARD_TOP = pick(150, 50)

    def __init__(self, name, dur, rings=(), fade_out=0.0):
        self.name, self.dur, self.rings, self.fade_out = name, dur, rings, fade_out
        poster = Image.open(os.path.join(WORK, 'poster.webp')).convert('RGB')
        self.scale = self.CARD_W / poster.width
        card_h = round(poster.height * self.scale)
        # background: cover-fit, blurred, darkened
        bgw = round(poster.width * H / poster.height)
        bg = poster.resize((bgw, H), Image.LANCZOS).crop(((bgw - W) // 2, 0, (bgw - W) // 2 + W, H))
        bg = bg.filter(ImageFilter.GaussianBlur(38))
        bg = Image.blend(bg, Image.new('RGB', (W, H), (6, 10, 30)), 0.5)
        self.bg = cv2.cvtColor(np.array(bg), cv2.COLOR_RGB2BGR)
        # card: rounded poster with a soft shadow, on a transparent canvas with a margin
        m = 70
        card = poster.resize((self.CARD_W, card_h), Image.LANCZOS).convert('RGBA')
        mask = Image.new('L', card.size, 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, card.width - 1, card.height - 1], radius=34, fill=255)
        card.putalpha(mask)
        canvas = Image.new('RGBA', (card.width + 2 * m, card.height + 2 * m), (0, 0, 0, 0))
        shadow = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
        ImageDraw.Draw(shadow).rounded_rectangle([m, m + 22, m + card.width, m + card.height + 22], radius=34, fill=(0, 0, 0, 170))
        canvas = Image.alpha_composite(canvas, shadow.filter(ImageFilter.GaussianBlur(26)))
        canvas.alpha_composite(card, (m, m))
        self.card = to_np(canvas)
        self.margin = m
        self.card_h = card_h
        self.center = (W / 2, self.CARD_TOP + card_h / 2)

    def frame(self, t, blur):
        out = self.bg.copy()
        s = 1 + 0.035 * ease(t / self.dur)
        cx, cy = self.center
        blit_scaled(out, self.card, cx, cy, s)
        for t0, t1, (px0, py0, px1, py1) in self.rings:
            if t0 <= t <= t1 + 0.3:
                def to_out(px, py):
                    return (cx + (px * self.scale - self.CARD_W / 2) * s,
                            cy + (py * self.scale - self.card_h / 2) * s)
                x0, y0 = to_out(px0, py0)
                x1, y1 = to_out(px1, py1)
                draw_highlight(out, x0 - 6, y0 - 6, x1 + 6, y1 + 6, (t - t0) / 0.3, (t - t1) / 0.3)
        if self.fade_out and t > self.dur - self.fade_out:
            k = 1 - ease((t - (self.dur - self.fade_out)) / self.fade_out)
            out = (out.astype(np.float32) * k).astype(np.uint8)
        return out


# ---------------------------------------------------------------- captions and labels

CHUNKS = {
    'poster': [('Scan this QR code,', 4), ('or open the link,', 4), ('to register for', 3), ('STEMFEST 2026!', 4)],
    'whatsapp': [('You can find the link', 5), ("in your class's", 3), ('WhatsApp group.', 2)],
    'account': [('Fill in your information,', 4), ('type in a', 3), ('suitable password,', 2), ('and then hit', 3), ('Create Account.', 2)],
    'welcome': [('Now, you can easily', 4), ('register for our events.', 4)],
    'forms': [('Tap Register,', 2), ('and you will land right', 5), ('on the registration forms.', 4)],
    'olympiad': [('To register for Olympiads,', 4), ('simply fill in', 3), ('your details,', 2), ('select your subjects,', 3), ('and hit Register.', 3)],
    'group': [('To register for group events,', 5), ('like the Escape Room', 4), ('and Project Display,', 3), ('switch to the', 3), ('Group Event tab.', 3)],
    'groupinfo': [('Fill in your group details,', 5), ("add your members'", 3), ('information', 1), ('and a preferred', 3), ('contact person,', 2), ('then click Register', 3), ('to join our group events!', 5)],
    'pay1': [('Now, to confirm', 3), ('your payment online,', 3), ('click Complete Payment.', 3)],
    'pay2': [('Follow the payment process,', 4), ('scroll down,', 2), ('and enter your', 3), ('bKash number', 2), ('and transaction ID', 3), ('for the payment.', 3), ('Then hit', 2), ('Submit Payment Details.', 3)],
    'outro': [('Registrations are open now.', 4), ('See you at STEMFEST!', 5)],
}


class Captions:
    """Word-synced caption chunks; the word being spoken is drawn in yellow."""

    def __init__(self, placements):
        self.items = []  # (start, end, [rgba per active display word])
        font_cache = {}
        for vo, g0 in placements:
            words = json.load(open(os.path.join(AUDIO, f'vo-{vo}.json')))['words']
            k = 0
            chunks = []
            for text, n in CHUNKS[vo]:
                ws = words[k:k + n]
                k += n
                chunks.append((text, ws))
            assert k == len(words), f'{vo}: chunks cover {k} of {len(words)} words'
            for i, (text, ws) in enumerate(chunks):
                start = g0 + ws[0]['start']
                end = g0 + (chunks[i + 1][1][0]['start'] if i + 1 < len(chunks) else ws[-1]['end'] + 0.45)
                disp = text.split(' ')
                size = 50
                while True:
                    font = font_cache.setdefault(size, ImageFont.truetype(FONT_BLACK, size))
                    if font.getlength(text) <= 860 or size <= 38:
                        break
                    size -= 2
                states = []
                for active in range(len(disp) + 1):
                    parts = []
                    for j, word in enumerate(disp):
                        parts.append((word + (' ' if j < len(disp) - 1 else ''), YELLOW if j == active else (255, 255, 255)))
                    states.append(pill(parts, font, 26, 11, INK + (165,), 24))
                times = [g0 + w['start'] for w in ws]
                self.items.append((start, end, states, times, len(disp)))

    def draw(self, dst, t, y):
        for start, end, states, times, nd in self.items:
            if start <= t < end:
                ns = len(times)
                k = max([i for i, s in enumerate(times) if s <= t], default=0)
                active = min(nd - 1, k * nd // ns)
                img = states[active]
                p = clamp01((t - start) / 0.14)
                blit_scaled(dst, img, W / 2, y, 0.9 + 0.1 * ease_out_back(p), ease(p) * CAPTION_ALPHA)


def step_label(num, text):
    font_n = ImageFont.truetype(FONT_BLACK, 34)
    font_t = ImageFont.truetype(FONT_BOLD, 36)
    asc, desc = font_t.getmetrics()
    h = 76
    tw = font_t.getlength(text)
    w = int(h + 18 + tw + 30)
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([0, 0, w - 1, h - 1], radius=h // 2, fill=INK + (240,))
    d.ellipse([8, 8, h - 8, h - 8], fill=TEAL + (255,))
    nw = font_n.getlength(str(num))
    na, nd_ = font_n.getmetrics()
    d.text((h / 2 - nw / 2, h / 2 - (na + nd_) / 2), str(num), font=font_n, fill=(255, 255, 255))
    d.text((h + 18, h / 2 - (asc + desc) / 2), text, font=font_t, fill=(255, 255, 255))
    return to_np(im)


def event_chip(text):
    font = ImageFont.truetype(FONT_BLACK, 50)
    return pill([(text, (255, 255, 255))], font, 34, 14, TEAL + (240,), 36)


# ---------------------------------------------------------------- timeline

def build(with_pay=True):
    rings_intro = [(0.45, 2.35, (40, 992, 365, 1315)), (2.4, 4.6, (395, 1232, 1050, 1312))]
    rings_outro = [(0.5, 4.9, (40, 992, 365, 1315)), (0.5, 4.9, (395, 1232, 1050, 1312))]

    # cameras are (time, centre x, window top, zoom) in source pixels; the 4:5 window is only
    # 1350 px tall, so its cameras follow the action down the page instead of framing it once
    scenes = [
        PosterScene('intro', 6.7, rings_intro),
        Scene('whatsapp', 3.4, 1,
              segs=[(0, 3.4, 0.0, 2.72)],
              cam=pick([(0.6, 540, 100, 1.0), (2.2, 540, 100, 1.22)],
                       [(0.6, 540, 100, 1.0), (2.2, 540, 300, 1.22)]),
              taps=[(3.05, 430, 1055)],
              boxes=[(0.95, 3.4, (128, 1020, 738, 1090))]),
        Scene('account', 6.0, 1,
              segs=[(0, 1.7, 3.75, 8.2), (1.7, 4.55, 9.4, 16.1), (4.55, 6.3, 16.1, 17.75)],
              cam=pick([(1.6, 540, 100, 1.0), (2.7, 540, 400, 1.0)],
                       [(1.6, 540, 100, 1.0), (2.2, 540, 500, 1.0), (4.2, 540, 990, 1.0)]),
              taps=[(4.45, 538, 1992)]),
        Scene('welcome', 5.6, 1,
              segs=[(0, 4.1, 17.8, 21.95), (4.1, 4.5, 22.0, 23.55), (4.5, 6.0, 23.6, 25.1)],
              cam=pick([(4.15, 540, 450, 1.0), (4.45, 540, 300, 1.0)],
                       [(4.15, 540, 500, 1.0), (4.45, 540, 420, 1.0)]),
              taps=[(3.95, 540, 1598)]),
        Scene('olympiad', 8.9, 2,
              # the page is still until 0.95 s, so the hold (and the tab highlight) stays inside that
              segs=[(0, 3.9, 0.0, 0.95), (3.9, 5.7, 0.95, 4.7),
                    (5.7, 7.1, 4.7, 7.3), (7.1, 8.4, 7.3, 9.6), (8.4, 9.3, 9.6, 10.1)],
              cam=pick([(0, 540, 300, 1.0), (6.9, 540, 300, 1.0), (7.9, 540, 600, 1.0)],
                       [(0, 540, 420, 1.0), (5.5, 540, 420, 1.0), (6.2, 540, 1000, 1.0),
                        (7.1, 540, 1000, 1.0), (7.9, 540, 1100, 1.0)]),
              taps=[(8.35, 540, 2190)],
              boxes=[(2.45, 3.6, (52, 754, 535, 864))]),
        Scene('group', 15.8, 2,
              segs=[(0, 5.35, 11.25, 11.85), (5.35, 6.6, 11.85, 12.6), (6.6, 7.0, 12.6, 12.75),
                    (7.0, 7.9, 19.95, 20.85), (7.9, 8.5, 21.85, 22.45), (8.5, 10.1, 22.45, 25.6),
                    (10.1, 16.2, 25.6, 26.85)],
              cam=pick([(0, 540, 300, 1.0), (4.9, 540, 260, 1.08), (6.6, 540, 260, 1.08), (6.98, 540, 250, 1.0),
                        (9.6, 540, 250, 1.0), (10.3, 540, 700, 1.0)],
                       [(0, 540, 420, 1.0), (4.9, 540, 400, 1.08), (6.6, 540, 400, 1.08), (6.98, 540, 420, 1.0),
                        (9.6, 540, 420, 1.0), (10.3, 540, 1100, 1.0)]),
              taps=[(5.3, 796, 808), (8.15, 420, 1387), (12.95, 540, 2195)],
              boxes=[(4.45, 6.3, (562, 754, 1034, 864)), (10.45, 12.5, (36, 1975, 1038, 2083))]),
    ]
    if with_pay:
        # payment: page 1 ("Registration Submitted!"), then pages 2+3 as one page scrolled down
        k = W / PAY_REF_W
        (p1, bg1), (page, bg2, off3) = payment_pages()

        def p3(x, y):  # a point on page 3, in the stitched page
            return x * k, y * k + off3

        trx_top = p3(0, 1037)[1]
        scenes += [
            StillScene('pay1', 5.0, p1, bg1,
                       cam=pick([(0, 540, 280, 1.0), (5.0, 540, 360, 1.06)],
                                [(0, 540, 400, 1.0), (5.0, 540, 440, 1.05)]),
                       taps=[(3.13, 223.5 * k, 935.5 * k)],
                       boxes=[(2.65, 5.0, (86 * k, 887 * k, 361 * k, 984 * k))]),
            StillScene('pay2', 10.3, page, bg2,
                       # the steps first, then "scroll down" to the filled-in payment form
                       cam=[(0, 540, 0, 1.0), (2.0, 540, 0, 1.0), (3.5, 540, trx_top - pick(1000, 520), 1.0)],
                       taps=[(7.95, *p3(361, 1388))],
                       boxes=[(3.77, 7.2, (*p3(72, 1246), *p3(650, 1316))),
                              (5.05, 7.2, (*p3(72, 1037), *p3(650, 1107))),
                              (7.93, 10.3, (*p3(72, 1347), *p3(650, 1429)))]),
        ]
    scenes.append(PosterScene('outro', 5.4, rings_outro, fade_out=0.7))
    starts = []
    t = 0.0
    for s in scenes:
        starts.append(t)
        t += s.dur
    total = t
    S = dict(zip([s.name for s in scenes], starts))

    # event-name chips while the voice names them (group scene, output space)
    g = next(s for s in scenes if s.name == 'group')
    cy = pick(1130, 1080)
    g.chips = [(2.2, 5.0, event_chip('Escape Room'), 300, cy), (3.25, 5.0, event_chip('Project Display'), 760, cy)]

    # transitions at each boundary: (duration, kind)
    trans = [(0.4, 'zoom'), (0.3, 'zoom'), (0.3, 'fade'), (0.45, 'fade'), (0.35, 'zoom')]
    trans += [(0.4, 'zoom'), (0.35, 'zoom'), (0.4, 'zoom')] if with_pay else [(0.4, 'zoom')]
    assert len(trans) == len(scenes) - 1
    after_group = S['pay1'] if with_pay else S['outro']

    vo = [
        ('poster', S['intro'] + 0.3), ('whatsapp', S['whatsapp'] + 0.2), ('account', S['account'] + 0.15),
        ('welcome', S['welcome'] + 0.15), ('forms', S['welcome'] + 3.45), ('olympiad', S['olympiad'] + 2.25),
        ('group', S['group'] + 0.2), ('groupinfo', S['group'] + 7.0),
    ]
    steps = [
        (S['whatsapp'], S['account'], step_label(1, 'Find the link')),
        (S['account'], S['welcome'], step_label(2, 'Create your account')),
        (S['welcome'], S['olympiad'], step_label(3, 'Open the registration form')),
        (S['olympiad'], S['group'], step_label(4, 'Olympiads')),
        (S['group'], after_group, step_label(5, 'Group events')),
    ]
    # in the reel, captions sit low by default and move up top where the page's own buttons are low
    # on screen (each switch is at a chunk boundary: "and a preferred", "and enter your"); the 4:5
    # cameras keep those buttons above the captions instead
    cap_y = pick([(S['group'] + 7.0 + 3.28, after_group, 330)], [])
    if with_pay:
        vo += [('pay1', S['pay1'] + 0.25), ('pay2', S['pay2'] + 0.25)]
        steps.append((S['pay1'], S['outro'], step_label(6, 'Complete your payment')))
        if not POST:
            cap_y.append((S['pay2'] + 0.25 + 2.76, S['outro'], 330))
    vo.append(('outro', S['outro'] + 0.35))

    sfx = []  # (file, time, gain)
    for (d, kind), st in zip(trans, starts[1:]):
        if kind == 'zoom':
            sfx.append(('sfx-whoosh.mp3', st - d / 2 - 0.12, 0.55))
    for s, st in zip(scenes, starts):
        for tt, *_ in getattr(s, 'taps', ()):
            sfx.append(('sfx-pop.mp3', st + tt, 0.3))
        for t0, *_ in getattr(s, 'chips', ()):
            sfx.append(('sfx-pop.mp3', st + t0, 0.4))
    return scenes, starts, trans, total, vo, steps, cap_y, sfx


def scale_frame(img, s):
    if abs(s - 1) < 1e-3:
        return img
    M = np.float32([[s, 0, (1 - s) * W / 2], [0, s, (1 - s) * H / 2]])
    return cv2.warpAffine(img, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)


def compose(T, scenes, starts, trans, total, captions, steps, cap_y, blur):
    active = []
    for i, (s, st) in enumerate(zip(scenes, starts)):
        pre = trans[i - 1][0] / 2 if i > 0 else 0
        post = trans[i][0] / 2 if i < len(trans) else 0
        if st - pre <= T < st + s.dur + post:
            active.append(i)
    if len(active) == 1:
        i = active[0]
        out = scenes[i].frame(T - starts[i], blur)
    else:
        i, j = active[0], active[1]
        d, kind = trans[i]
        p = ease((T - (starts[j] - d / 2)) / d)
        a = scenes[i].frame(T - starts[i], blur)
        b = scenes[j].frame(T - starts[j], blur)
        if kind == 'zoom':
            a = scale_frame(a, 1 + 0.09 * p)
            b = scale_frame(b, 1.09 - 0.09 * p)
        out = cv2.addWeighted(a, 1 - p, b, p, 0)

    for t0, t1, img in steps:
        if t0 - 0.1 <= T < t1:
            p_in = ease((T - t0) / 0.35)
            p_out = ease((T - (t1 - 0.25)) / 0.25)
            blit(out, img, 40 - (1 - p_in) * 60, STEP_Y, p_in * (1 - p_out) * STEP_ALPHA)
    y = CAPTION_Y
    for t0, t1, yy in cap_y:
        if t0 <= T < t1:
            y = yy
    captions.draw(out, T, y)
    return out


def mix_audio(vo, sfx, total, path, stems=False):
    inputs = ['-i', os.path.join(AUDIO, 'music.mp3')]
    for name, _ in vo:
        inputs += ['-i', os.path.join(AUDIO, f'vo-{name}.mp3')]
    for f, _, _ in sfx:
        inputs += ['-i', os.path.join(AUDIO, f)]
    parts, vlabels, slabels = [], [], []
    for k, (_, t) in enumerate(vo):
        ms = int(t * 1000)
        parts.append(f'[{k + 1}:a]aresample=48000,aformat=channel_layouts=stereo,adelay={ms}|{ms}[v{k}]')
        vlabels.append(f'[v{k}]')
    base = 1 + len(vo)
    for k, (_, t, gain) in enumerate(sfx):
        ms = max(0, int(t * 1000))
        parts.append(f'[{base + k}:a]aresample=48000,aformat=channel_layouts=stereo,volume={gain},adelay={ms}|{ms}[s{k}]')
        slabels.append(f'[s{k}]')
    parts.append(f'{"".join(vlabels)}amix=inputs={len(vlabels)}:normalize=0:duration=longest,apad,atrim=0:{total:.3f}[vo]')
    parts.append(f'{"".join(slabels)}amix=inputs={len(slabels)}:normalize=0:duration=longest,apad,atrim=0:{total:.3f}[fx]')
    # the music dips 6 dB while each line is spoken (short ramps either side), and sits steady otherwise
    spans = []
    for name, t in vo:
        end = json.load(open(os.path.join(AUDIO, f'vo-{name}.json')))['words'][-1]['end']
        spans.append(f'clip(min((t-{t - 0.3:.3f})/0.3,({t + end + 0.4:.3f}-t)/0.4),0,1)')
    duck = spans[0]
    for s in spans[1:]:
        duck = f'max({duck},{s})'
    parts.append(f'[0:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:{total:.3f},'
                 f'afade=t=in:d=0.8,afade=t=out:st={total - 2.6:.3f}:d=2.6,'
                 f"volume='0.36*(1-0.5*{duck})':eval=frame[md]")
    if stems:  # voice and ducked music as separate files, for checking the balance
        graph = ';'.join(parts + ['[fx]anullsink'])
        subprocess.run([FFMPEG, '-hide_banner', '-loglevel', 'error', '-y', *inputs, '-filter_complex', graph,
                        '-map', '[vo]', '-c:a', 'pcm_s24le', path.replace('.wav', '-vo.wav'),
                        '-map', '[md]', '-c:a', 'pcm_s24le', path.replace('.wav', '-md.wav')], check=True)
        return
    parts.append('[vo][md][fx]amix=inputs=3:normalize=0:duration=first[mix]')
    raw = path.replace('.wav', '-raw.wav')
    subprocess.run([FFMPEG, '-hide_banner', '-loglevel', 'error', '-y', *inputs,
                    '-filter_complex', ';'.join(parts), '-map', '[mix]', '-c:a', 'pcm_s24le', raw], check=True)
    # two-pass loudness normalisation to Instagram's -14 LUFS
    r = subprocess.run([FFMPEG, '-hide_banner', '-i', raw, '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json',
                        '-f', 'null', '-'], capture_output=True, text=True)
    m = json.loads(r.stderr[r.stderr.rindex('{'):r.stderr.rindex('}') + 1])
    af = (f"loudnorm=I=-14:TP=-1.5:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:"
          f"measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true")
    subprocess.run([FFMPEG, '-hide_banner', '-loglevel', 'error', '-y', '-i', raw, '-af', af + ',aresample=48000',
                    '-c:a', 'pcm_s24le', path], check=True)
    print(f"audio: measured {m['input_i']} LUFS -> -14 LUFS")


def main():
    blur = json.load(open(os.path.join(WORK, 'blur.json')))
    with_pay = '--no-pay' not in sys.argv  # --no-pay: leave out the payment screenshots (pay1-3)
    scenes, starts, trans, total, vo, steps, cap_y, sfx = build(with_pay)
    captions = Captions(vo)
    print(f'timeline {total:.2f} s: ' + ', '.join(f'{s.name}@{st:.2f}' for s, st in zip(scenes, starts)))
    os.makedirs(OUT, exist_ok=True)

    if '--preview' in sys.argv:
        # contact sheet of frames from a..b every `step` seconds, 8 per row, timestamped
        a, b = float(sys.argv[2]), float(sys.argv[3])
        step = float(sys.argv[4]) if len(sys.argv) > 4 else 0.5
        tiles = []
        t = a
        while t < b:
            f = cv2.resize(compose(t, scenes, starts, trans, total, captions, steps, cap_y, blur), (360, round(360 * H / W)), interpolation=cv2.INTER_AREA)
            cv2.putText(f, f'{t:.2f}', (8, 34), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (0, 0, 0), 5, cv2.LINE_AA)
            cv2.putText(f, f'{t:.2f}', (8, 34), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (0, 255, 255), 2, cv2.LINE_AA)
            tiles.append(f)
            t = round(t + step, 3)
        cols = 8
        blank = np.full_like(tiles[0], 90)
        rows = [np.hstack(tiles[r:r + cols] + [blank] * (cols - len(tiles[r:r + cols]))) for r in range(0, len(tiles), cols)]
        path = os.path.join(WORK, f'preview{"_4x5" if POST else ""}_{a:05.1f}-{b:05.1f}.jpg')
        cv2.imwrite(path, np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 90])
        print('preview sheet', path)
        return
    if '--stems' in sys.argv:
        mix_audio(vo, sfx, total, os.path.join(WORK, 'audio.wav'), stems=True)
        print('stems in', WORK)
        return
    if '--still' in sys.argv:
        t = float(sys.argv[2])
        path = os.path.join(WORK, f'still_{t:05.2f}.png')
        cv2.imwrite(path, compose(t, scenes, starts, trans, total, captions, steps, cap_y, blur))
        print('still', path)
        return

    video = os.path.join(WORK, 'video.mp4')
    enc = subprocess.Popen([FFMPEG, '-hide_banner', '-loglevel', 'error', '-y',
                            '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                            '-c:v', 'libx264', '-preset', 'slow', '-crf', '15', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
                            '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
                            '-vf', 'scale=out_color_matrix=bt709:out_range=tv', video], stdin=subprocess.PIPE)
    n = int(round(total * FPS))
    for k in range(n):
        enc.stdin.write(compose(k / FPS, scenes, starts, trans, total, captions, steps, cap_y, blur).tobytes())
        if k % 150 == 0:
            print(f'  frame {k}/{n}', flush=True)
    enc.stdin.close()
    enc.wait()

    audio = os.path.join(WORK, 'audio.wav')
    mix_audio(vo, sfx, total, audio)
    name = 'stemfest-register' + ('' if with_pay else '-no-payment') + ('-4x5' if POST else '')
    final = os.path.join(OUT, name + '.mp4')
    subprocess.run([FFMPEG, '-hide_banner', '-loglevel', 'error', '-y', '-i', video, '-i', audio,
                    '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '320k', '-ar', '48000',
                    '-movflags', '+faststart', '-shortest', final], check=True)
    print('wrote', final)


if __name__ == '__main__':
    main()

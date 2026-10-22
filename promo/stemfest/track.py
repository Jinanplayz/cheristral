"""Find the email address and phone number in every frame where the forms show them,
so the renderer can blur them. Writes work/blur.json: {clip: {frame: [[x0,y0,x1,y1], ...]}}.

Templates are cut from reference frames (bright text inside a rough region), matched at
half resolution, and gaps of a few frames (fast scrolls, text sliding under the browser
bar) are filled by interpolating or extrapolating the box.
"""
import json
import os
import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.environ.get('STEMFEST_WORK') or os.path.join(HERE, 'work')
FPS = 60

caps = {c: cv2.VideoCapture(os.path.join(WORK, f'clip{c}.mp4')) for c in (1, 2)}


def gray_at(clip, idx):
    cap = caps[clip]
    cap.set(cv2.CAP_PROP_POS_FRAMES, idx)
    ok, f = cap.read()
    return cv2.cvtColor(f, cv2.COLOR_BGR2GRAY) if ok else None


def template(clip, t, roi):
    g = gray_at(clip, round(t * FPS))
    x0, y0, x1, y1 = roi
    ys, xs = np.where(g[y0:y1, x0:x1] > 150)
    box = (x0 + xs.min() - 4, y0 + ys.min() - 4, x0 + xs.max() + 5, y0 + ys.max() + 5)
    return g[box[1]:box[3], box[0]:box[2]], box


T = {
    'email_a': template(1, 13.0, (220, 965, 800, 1025)),
    'phone_a': template(1, 13.0, (220, 1180, 500, 1240)),
    'email_r': template(2, 6.6, (60, 1240, 660, 1300)),
    'phone_r': template(2, 6.6, (60, 1010, 440, 1065)),
}
for k, (img, box) in T.items():
    cv2.imwrite(os.path.join(WORK, f'tpl_{k}.png'), img)
    print(k, 'template box', box)

RANGES = [  # clip, start s, end s, templates (each range is one form page)
    (1, 9.3, 17.75, ['email_a', 'phone_a']),
    (1, 23.55, 27.2, ['email_r', 'phone_r']),
    (2, 0.0, 11.95, ['email_r', 'phone_r']),
]
# On each form the two fields sit a fixed distance apart, so one found box places the other.
PARTNER = {
    'email_a': ('phone_a', 0, 216), 'phone_a': ('email_a', 0, -216),
    'email_r': ('phone_r', 1, 228), 'phone_r': ('email_r', -1, -228),  # (partner, dx, dy) = self - partner
}
THRESH = 0.62
GAP = 14       # frames to interpolate across
EXTRA = 24     # frames to extrapolate past the first/last detection

out = {1: {}, 2: {}}
for clip, a, b, names in RANGES:
    i0, i1 = round(a * FPS), round(b * FPS)
    cap = caps[clip]
    cap.set(cv2.CAP_PROP_POS_FRAMES, i0)
    hits = {n: {} for n in names}
    for i in range(i0, i1):
        ok, f = cap.read()
        if not ok:
            break
        g = cv2.cvtColor(f, cv2.COLOR_BGR2GRAY)
        small = cv2.resize(g, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)
        for n in names:
            tpl, _ = T[n]
            ts = cv2.resize(tpl, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)
            r = cv2.matchTemplate(small, ts, cv2.TM_CCOEFF_NORMED)
            _, v, _, loc = cv2.minMaxLoc(r)
            if v >= THRESH:
                x, y = loc[0] * 2, loc[1] * 2
                hits[n][i] = (x, y, x + tpl.shape[1], y + tpl.shape[0], v)
    tracks = {}
    for n in names:
        h = hits[n]
        idx = sorted(h)
        print(f'clip{clip} {a:>5}-{b:<5} {n}: {len(idx)} of {i1 - i0} frames detected')
        if not idx:
            continue
        boxes = tracks[n] = {i: h[i][:4] for i in idx}
        # interpolate short gaps
        for p, q in zip(idx, idx[1:]):
            if 1 < q - p <= GAP:
                for i in range(p + 1, q):
                    w = (i - p) / (q - p)
                    boxes[i] = tuple(h[p][k] * (1 - w) + h[q][k] * w for k in range(4))
        # extrapolate before the first and after the last detection of each run
        runs, start = [], idx[0]
        for p, q in zip(idx, idx[1:]):
            if q - p > GAP:
                runs.append((start, p))
                start = q
        runs.append((start, idx[-1]))
        for s, e in runs:
            for edge, step in ((e, 1), (s, -1)):
                ref = edge - 6 * step
                ref = ref if ref in h else edge
                vy = (h[edge][1] - h[ref][1]) / max(1, abs(edge - ref)) * step if ref != edge else 0
                for k in range(1, EXTRA + 1):
                    i = edge + k * step
                    if i in boxes or not (i0 <= i < i1):
                        continue
                    dy = vy * k * step
                    x0, y0, x1, y1 = h[edge][:4]
                    boxes[i] = (x0, y0 + dy, x1, y1 + dy)
    for n, boxes in tracks.items():
        partner, dx, dy = PARTNER[n]
        w = T[n][0].shape[1]
        inferred = 0
        for i, (px0, py0, px1, py1) in tracks.get(partner, {}).items():
            if i not in boxes:
                boxes[i] = (px0 + dx, py0 + dy, px0 + dx + w, py0 + dy + T[n][0].shape[0])
                inferred += 1
        print(f'  {n}: +{inferred} frames placed from {partner}')
        for i, bx in boxes.items():
            out[clip].setdefault(i, []).append([round(v) for v in bx])

with open(os.path.join(WORK, 'blur.json'), 'w') as fh:
    json.dump(out, fh)
print('frames with boxes:', {c: len(v) for c, v in out.items()})

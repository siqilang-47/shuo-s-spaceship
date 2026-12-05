#!/usr/bin/env python3
"""
手写信照片整理脚本（可重复运行）

用法（在项目根目录运行）：
    python3 tools/process_letters.py                       # 处理 _inbox/信件/ 里全部
    python3 tools/process_letters.py --only 坏坏,小何       # 只处理这几封（名字 = 文件名或编号的一部分）
    python3 tools/process_letters.py --ink 鼠尾草           # 这几封用「只抠字迹」模式
    python3 tools/process_letters.py --rotate 坏坏          # 这几封先顺时针转 90 度
    python3 tools/process_letters.py --rotate 坏坏:-90      # 逆时针转 90 度（也可以写 180）
    python3 tools/process_letters.py --no-overview          # 不重画总览图

需要的库：pip install opencv-python-headless pillow numpy pillow-heif（heic 照片才需要最后一个）

输入：
    _inbox/信件/             信的照片（jpg / png / heic），05-1、05-2 这种 = 同一封信的多页
    _inbox/信件清单.txt      可选，每行「编号｜署名｜一句话摘要」（全角 ｜ 或半角 | 都行）
                            文件名里含编号（05、05-1）或署名的照片对应这一行。
                            没有清单时按文件名排序自动编号，署名 = 文件名。
    _inbox/信件设置.txt      可选，每行「名字 ink」或「名字 rotate 90」，效果和命令行一样，
                            方便把单独的调整记下来，下次重跑不用再敲。

输出（不直接进网站）：
    _letters_preview/<编号>-<署名>.webp    长边 1600、≤ 400 KB
    _letters_preview/总览.jpg             左原图、右处理后
    _letters_preview/报告.txt             每封信用了哪种方法、有没有找到纸边
"""
from __future__ import annotations

import argparse
import hashlib
import io
import math
import os
import re
import sys
from dataclasses import dataclass, field

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

try:
    import cv2
except ImportError:  # pragma: no cover
    sys.exit('缺少 OpenCV：请先运行  pip install opencv-python-headless')

try:
    import pillow_heif  # type: ignore

    pillow_heif.register_heif_opener()
except ImportError:
    pass

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IN_DIR = os.path.join(ROOT, '_inbox', '信件')
LIST_FILE = os.path.join(ROOT, '_inbox', '信件清单.txt')
SETTINGS_FILE = os.path.join(ROOT, '_inbox', '信件设置.txt')
OUT_DIR = os.path.join(ROOT, '_letters_preview')

# ---- 外观参数 ----
BG_COLOR = (0x12, 0x20, 0x4A)       # 网站深海军蓝
CREAM = np.array([247, 241, 227], np.float32) / 255.0   # 米白信纸
LONG_SIDE = 1600                    # 输出长边
MAX_BYTES = 400 * 1024              # 每张上限
MARGIN = 0.09                       # 信纸四周留白（占画布短边的比例）
MAX_TILT = 1.5                      # 随机微旋转（度）
EXTS = ('.jpg', '.jpeg', '.png', '.heic', '.heif', '.webp')


# ---------------------------------------------------------------- 读入


@dataclass
class Letter:
    path: str
    num: str            # 编号，比如 05 或 05-1
    name: str           # 署名
    summary: str = ''
    ink: bool = False
    rotate: int = 0
    notes: list[str] = field(default_factory=list)
    bad: bool = False   # 报告里标出来

    @property
    def out_name(self) -> str:
        safe = re.sub(r'[\\/:*?"<>|\s]+', '_', self.name)
        return f'{self.num}-{safe}' if safe and safe != self.num else self.num


def read_list() -> list[tuple[str, str, str]]:
    if not os.path.exists(LIST_FILE):
        return []
    rows = []
    with open(LIST_FILE, encoding='utf-8-sig') as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith('#'):
                continue
            parts = [p.strip() for p in re.split(r'[｜|]', line)]
            while len(parts) < 3:
                parts.append('')
            rows.append((parts[0], parts[1], parts[2]))
    return rows


def find_letters() -> list[Letter]:
    files = sorted(
        f for f in os.listdir(IN_DIR) if not f.startswith('.') and f.lower().endswith(EXTS)
    )
    rows = read_list()
    letters: list[Letter] = []
    used: set[str] = set()
    for num, name, summary in rows:
        num = num.strip()
        # 文件名开头是编号（05 / 05-1 / 05_2），或文件名里含署名
        pat = re.compile(rf'^0*{re.escape(num.lstrip("0") or "0")}(?:[-_ ](\d+))?(?!\d)')
        hits = []
        for f in files:
            stem = os.path.splitext(f)[0]
            m = pat.match(stem)
            if m or (name and name in stem):
                page = m.group(1) if m and m.group(1) else None
                hits.append((page, f))
        if not hits:
            print(f'⚠️  清单第「{num}」行（{name}）没找到对应的照片')
            continue
        hits.sort(key=lambda h: (int(h[0]) if h[0] else 0, h[1]))
        for i, (page, f) in enumerate(hits):
            n = num.zfill(2)
            if len(hits) > 1:
                n = f'{n}-{page or i + 1}'
            letters.append(Letter(os.path.join(IN_DIR, f), n, name, summary))
            used.add(f)
    # 清单里没写的照片：接着往后编号
    rest = [f for f in files if f not in used]
    if rows and rest:
        print(f'⚠️  这些照片不在清单里，按文件名接着编号：{", ".join(rest)}')
    start = len(rows)
    groups: dict[str, list[str]] = {}
    for f in rest:
        stem = os.path.splitext(f)[0]
        m = re.match(r'^(.*?)[-_](\d+)$', stem)
        key = m.group(1) if m else stem
        groups.setdefault(key, []).append(f)
    for gi, (key, fs) in enumerate(groups.items()):
        n = str(start + gi + 1).zfill(2)
        for pi, f in enumerate(sorted(fs)):
            num = f'{n}-{pi + 1}' if len(fs) > 1 else n
            letters.append(Letter(os.path.join(IN_DIR, f), num, key))
    return letters


def load_rgb(path: str) -> np.ndarray:
    im = Image.open(path)
    im = ImageOps.exif_transpose(im)
    if im.mode in ('RGBA', 'LA', 'P'):
        im = im.convert('RGBA')
        bg = Image.new('RGBA', im.size, (255, 255, 255, 255))
        bg.alpha_composite(im)
        im = bg
    return np.asarray(im.convert('RGB'))


# ---------------------------------------------------------------- 1. 找纸、拉正


def order_quad(pts: np.ndarray) -> np.ndarray:
    pts = pts.reshape(4, 2).astype(np.float32)
    s = pts.sum(1)
    d = np.diff(pts, axis=1).ravel()
    return np.array([pts[s.argmin()], pts[d.argmin()], pts[s.argmax()], pts[d.argmax()]], np.float32)


def quad_ok(q: np.ndarray, w: int, h: int) -> bool:
    area = cv2.contourArea(q)
    if area < 0.2 * w * h or area > 0.985 * w * h:
        return False
    if not cv2.isContourConvex(q.reshape(-1, 1, 2).astype(np.int32)):
        return False
    # 每个角在 50°~130° 之间（拍歪也不会歪得更厉害）
    for i in range(4):
        a, b, c = q[i - 1], q[i], q[(i + 1) % 4]
        v1, v2 = a - b, c - b
        cos = np.dot(v1, v2) / (np.linalg.norm(v1) * np.linalg.norm(v2) + 1e-6)
        ang = math.degrees(math.acos(np.clip(cos, -1, 1)))
        if not 50 <= ang <= 130:
            return False
    return True


def touches_border(q: np.ndarray, w: int, h: int, tol: float = 0.012) -> int:
    """四条边里有几条贴着照片边（贴边的那条其实不是纸边）。"""
    tx, ty = w * tol, h * tol
    n = 0
    for i in range(4):
        a, b = q[i], q[(i + 1) % 4]
        if (a[0] < tx and b[0] < tx) or (a[0] > w - tx and b[0] > w - tx) \
                or (a[1] < ty and b[1] < ty) or (a[1] > h - ty and b[1] > h - ty):
            n += 1
    return n


def contrast_inside(small: np.ndarray, q: np.ndarray) -> float:
    """纸里面和纸外面的亮度差（越大越像真正的纸边）。"""
    h, w = small.shape[:2]
    mask = np.zeros((h, w), np.uint8)
    cv2.fillConvexPoly(mask, q.astype(np.int32), 255)
    ring = cv2.dilate(mask, np.ones((25, 25), np.uint8)) - mask
    inner = cv2.erode(mask, np.ones((25, 25), np.uint8)) - cv2.erode(mask, np.ones((51, 51), np.uint8))
    g = cv2.cvtColor(small, cv2.COLOR_RGB2LAB).astype(np.float32)
    if ring.sum() == 0 or inner.sum() == 0:
        return 0.0
    a = g[inner > 0].mean(0)
    b = g[ring > 0].mean(0)
    return float(np.linalg.norm(a - b))


def candidate_quads(small: np.ndarray) -> list[np.ndarray]:
    h, w = small.shape[:2]
    out = []
    hsv = cv2.cvtColor(small, cv2.COLOR_RGB2HSV)
    lab = cv2.cvtColor(small, cv2.COLOR_RGB2LAB)
    L = cv2.GaussianBlur(lab[..., 0], (5, 5), 0)
    S = hsv[..., 1].astype(np.int16)
    # 方法 A：「又亮又不太彩」的区域（白纸）
    paper = np.clip(L.astype(np.int16) - S, 0, 255).astype(np.uint8)
    masks = []
    t, m1 = cv2.threshold(paper, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    masks.append(m1)
    masks.append(cv2.threshold(L, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[1])
    # 方法 B：边缘
    edges = cv2.Canny(L, 30, 90)
    edges = cv2.dilate(edges, np.ones((3, 3), np.uint8))
    for m in masks:
        m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
        m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((9, 9), np.uint8))
        cnts, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        out += quads_from_contours(cnts)
    cnts, _ = cv2.findContours(edges, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
    out += quads_from_contours(cnts)
    return [q for q in out if quad_ok(q, w, h)]


def quads_from_contours(cnts) -> list[np.ndarray]:
    res = []
    for c in sorted(cnts, key=cv2.contourArea, reverse=True)[:5]:
        hull = cv2.convexHull(c)
        peri = cv2.arcLength(hull, True)
        for eps in (0.015, 0.02, 0.03, 0.04, 0.05):
            ap = cv2.approxPolyDP(hull, eps * peri, True)
            if len(ap) == 4:
                res.append(order_quad(ap))
                break
    return res


def find_paper(img: np.ndarray, L: Letter) -> np.ndarray:
    h, w = img.shape[:2]
    scale = 800 / max(h, w)
    small = cv2.resize(img, (round(w * scale), round(h * scale)), interpolation=cv2.INTER_AREA)
    sh, sw = small.shape[:2]
    best, best_score = None, 0.0
    for q in candidate_quads(small):
        border = touches_border(q, sw, sh)
        if border >= 2:
            continue
        c = contrast_inside(small, q)
        score = c * (1 - 0.35 * border) * (0.6 + 0.4 * cv2.contourArea(q) / (sw * sh))
        if c > 12 and score > best_score:
            best, best_score = q, score
    if best is None:
        L.notes.append('没找到纸的四条边，只做了普通裁切')
        L.bad = True
        return plain_crop(img, small, scale)
    q = best / scale
    wa = np.linalg.norm(q[1] - q[0]); wb = np.linalg.norm(q[2] - q[3])
    ha = np.linalg.norm(q[3] - q[0]); hb = np.linalg.norm(q[2] - q[1])
    ow, oh = int(max(wa, wb)), int(max(ha, hb))
    dst = np.array([[0, 0], [ow - 1, 0], [ow - 1, oh - 1], [0, oh - 1]], np.float32)
    M = cv2.getPerspectiveTransform(q.astype(np.float32), dst)
    warped = cv2.warpPerspective(img, M, (ow, oh), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    # 纸边往里收一点，去掉残留的桌面细线
    inset = int(min(ow, oh) * 0.008)
    area = cv2.contourArea(best) / (sw * sh)
    L.notes.append(f'找到纸边并拉正（纸占照片 {area:.0%}）')
    return warped[inset:oh - inset, inset:ow - inset]


def plain_crop(img: np.ndarray, small: np.ndarray, scale: float) -> np.ndarray:
    """找不到纸边：裁掉四周明显是背景（颜色和中间差很多）的窄条，再收 1.5%。"""
    h, w = img.shape[:2]
    lab = cv2.cvtColor(small, cv2.COLOR_RGB2LAB).astype(np.float32)
    sh, sw = lab.shape[:2]
    center = np.median(lab[sh // 4: 3 * sh // 4, sw // 4: 3 * sw // 4].reshape(-1, 3), 0)

    def bg_cols(arr):  # arr: 行/列序列
        n = 0
        for line in arr:
            d = np.linalg.norm(np.median(line, 0) - center)
            if d > 30:
                n += 1
            else:
                break
        return n

    top = bg_cols(lab[: sh // 3])
    bot = bg_cols(lab[::-1][: sh // 3])
    left = bg_cols(lab.transpose(1, 0, 2)[: sw // 3])
    right = bg_cols(lab.transpose(1, 0, 2)[::-1][: sw // 3])
    x0 = int(left / scale + w * 0.015); x1 = int(w - right / scale - w * 0.015)
    y0 = int(top / scale + h * 0.015); y1 = int(h - bot / scale - h * 0.015)
    return img[y0:y1, x0:x1]


# ---------------------------------------------------------------- 2. 清理


def poly_terms(xs: np.ndarray, ys: np.ndarray, deg: int = 3) -> np.ndarray:
    cols = [xs ** i * ys ** j for i in range(deg + 1) for j in range(deg + 1 - i)]
    return np.stack(cols, -1)


def estimate_background(img: np.ndarray) -> np.ndarray:
    """用平滑曲面拟合「纸本身」的颜色（自动跳过字迹、彩笔、贴纸），返回和原图一样大的背景。"""
    h, w = img.shape[:2]
    gs = 96
    sm = cv2.resize(img, (gs, round(gs * h / w)) if w >= h else (round(gs * w / h), gs),
                    interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    # 先取局部最亮（去掉细笔画），再中值
    sm = cv2.dilate(sm, np.ones((3, 3), np.uint8))
    gh, gw = sm.shape[:2]
    yy, xx = np.mgrid[0:gh, 0:gw]
    X = poly_terms(xx.ravel() / gw - 0.5, yy.ravel() / gh - 0.5)
    pix = sm.reshape(-1, 3)
    keep = np.ones(len(pix), bool)
    lum = pix.mean(1)
    sat = pix.max(1) - pix.min(1)
    keep &= lum > np.percentile(lum, 25)
    coef = None
    for _ in range(4):
        coef, *_ = np.linalg.lstsq(X[keep], pix[keep], rcond=None)
        fit = X @ coef
        res = pix - fit
        dark = res.mean(1)
        chroma = np.abs(res - res.mean(1, keepdims=True)).max(1)
        keep = (dark > -0.06) & (chroma < 0.05) & (sat < np.percentile(sat, 85) + 0.05)
        if keep.sum() < 50:
            break
    yy, xx = np.mgrid[0:h:4, 0:w:4]
    Xf = poly_terms(xx.ravel() / w - 0.5, yy.ravel() / h - 0.5)
    bg = (Xf @ coef).reshape(xx.shape[0], xx.shape[1], 3).astype(np.float32)
    bg = cv2.resize(bg, (w, h), interpolation=cv2.INTER_LINEAR)
    return np.clip(bg, 0.25, 1.2)


def clean(img: np.ndarray, L: Letter) -> tuple[np.ndarray, np.ndarray]:
    """返回（米白纸上的结果 0~1，笔迹浓度 0~1）。"""
    f = img.astype(np.float32) / 255
    bg = estimate_background(img)
    r = np.clip(f / bg, 0, 1.2)                 # 纸 ≈ 1（同时去掉光照不均和偏色）
    lum = r @ np.array([0.3, 0.59, 0.11], np.float32)
    d = np.clip(1 - lum, 0, 1)                  # 「有多深」
    lo = 0.07
    ink_d = d[d > 0.2]
    hi = max(0.35, float(np.percentile(ink_d, 97))) if ink_d.size > 200 else 0.5
    d2 = np.clip((d - lo) / (hi - lo), 0, 1) ** 0.8
    gain = np.where(d > 1e-3, d2 / np.maximum(d, 1e-3), 0)[..., None]
    out = 1 - np.clip((1 - np.clip(r, 0, 1)) * gain, 0, 1)
    # 彩色笔迹稍微提一点饱和度，免得被洗淡
    hsv = cv2.cvtColor(out, cv2.COLOR_RGB2HSV)
    hsv[..., 1] = np.clip(hsv[..., 1] * (1 + 0.25 * d2), 0, 1)
    out = cv2.cvtColor(hsv, cv2.COLOR_HSV2RGB)
    paper_tint = np.abs(bg.mean((0, 1)) - bg.mean()).max()
    if paper_tint > 0.06:
        L.notes.append('原纸偏色明显，已调成米白')
    return out * CREAM, d2


def ink_only(img: np.ndarray, L: Letter) -> np.ndarray:
    """只抠字迹：把笔迹放到一张新的米白信纸上。"""
    _, d2 = clean(img, L)
    f = img.astype(np.float32) / 255
    bg = estimate_background(img)
    r = np.clip(f / bg, 0, 1)
    # 笔迹 = 足够深的地方；软边避免锯齿
    a = np.clip((d2 - 0.28) / 0.35, 0, 1)
    a = cv2.GaussianBlur(a, (0, 0), 0.6)
    ys, xs = np.where(a > 0.5)
    if len(xs) < 50:
        L.notes.append('只抠字迹：几乎没找到笔迹')
        L.bad = True
        return np.ones_like(f) * CREAM
    # 去掉零星噪点后取字迹范围
    x0, x1 = np.percentile(xs, [0.3, 99.7]).astype(int)
    y0, y1 = np.percentile(ys, [0.3, 99.7]).astype(int)
    a = a[y0:y1 + 1, x0:x1 + 1]
    color = r[y0:y1 + 1, x0:x1 + 1]
    # 笔迹颜色：加深一点，保留色相
    color = np.clip(color, 0, 1) ** 1.6
    ch, cw = a.shape
    pad = int(max(ch, cw) * 0.12)
    W, H = cw + 2 * pad, ch + 2 * pad
    # 纸按 3:4 / 4:3 撑开
    if W >= H:
        W, H = max(W, round(H * 4 / 3)), max(H, round(W * 3 / 4))
    else:
        W, H = max(W, round(H * 3 / 4)), max(H, round(W * 4 / 3))
    paper = new_paper(W, H, seed_of(L.path))
    ox, oy = (W - cw) // 2, (H - ch) // 2
    region = paper[oy:oy + ch, ox:ox + cw]
    paper[oy:oy + ch, ox:ox + cw] = region * (1 - a[..., None]) + color * CREAM * a[..., None]
    L.notes.append('只抠字迹模式')
    return paper


def new_paper(w: int, h: int, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    grain = rng.normal(0, 1, (h // 3 + 1, w // 3 + 1)).astype(np.float32)
    grain = cv2.resize(cv2.GaussianBlur(grain, (0, 0), 1.2), (w, h))
    p = np.ones((h, w, 3), np.float32) * CREAM
    p += grain[..., None] * 0.012
    # 边缘略暗一点点，像真的纸
    yy, xx = np.mgrid[0:h, 0:w]
    v = ((xx / w - 0.5) ** 2 + (yy / h - 0.5) ** 2)
    p *= (1 - 0.05 * v)[..., None]
    return np.clip(p, 0, 1)


# ---------------------------------------------------------------- 3. 放到星空背景上


def seed_of(s: str) -> int:
    return int(hashlib.md5(os.path.basename(s).encode()).hexdigest()[:8], 16)


def star_canvas(w: int, h: int, seed: int) -> Image.Image:
    rng = np.random.default_rng(seed)
    base = np.ones((h, w, 3), np.float32) * np.array(BG_COLOR, np.float32)
    # 很淡的上下渐变
    yy = np.linspace(-1, 1, h)[:, None, None]
    base *= 1 + 0.06 * -yy
    stars = np.zeros((h, w), np.float32)
    n = int(w * h / 4500)
    xs = rng.integers(0, w, n); ys = rng.integers(0, h, n)
    br = rng.random(n) ** 3 * 0.55 + 0.08
    stars[ys, xs] = br
    stars = cv2.GaussianBlur(stars, (0, 0), 0.9) * 4
    # 几颗稍大的
    big = np.zeros((h, w), np.float32)
    for _ in range(max(6, n // 60)):
        big[rng.integers(0, h), rng.integers(0, w)] = rng.random() * 0.6 + 0.3
    big = cv2.GaussianBlur(big, (0, 0), 2.2) * 18
    s = np.clip(stars + big, 0, 0.55)[..., None]
    out = base + (np.array([235, 238, 255], np.float32) - base) * s
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def compose(paper: np.ndarray, L: Letter) -> Image.Image:
    ph, pw = paper.shape[:2]
    landscape = pw > ph
    W, H = (LONG_SIDE, LONG_SIDE * 3 // 4) if landscape else (LONG_SIDE * 3 // 4, LONG_SIDE)
    seed = seed_of(L.path)
    canvas = star_canvas(W, H, seed).convert('RGBA')
    m = int(min(W, H) * MARGIN)
    s = min((W - 2 * m) / pw, (H - 2 * m) / ph)
    nw, nh = round(pw * s), round(ph * s)
    im = Image.fromarray((np.clip(paper, 0, 1) * 255).astype(np.uint8)).resize((nw, nh), Image.LANCZOS)
    im = im.convert('RGBA')
    angle = (np.random.default_rng(seed + 7).random() * 2 - 1) * MAX_TILT
    rot = im.rotate(angle, resample=Image.BICUBIC, expand=True)
    # 投影
    alpha = rot.getchannel('A')
    shadow = Image.new('RGBA', rot.size, (0, 0, 10, 0))
    shadow.putalpha(alpha.point(lambda v: v * 0.55))
    pad = 60
    sh = Image.new('RGBA', (rot.width + 2 * pad, rot.height + 2 * pad), (0, 0, 0, 0))
    sh.alpha_composite(shadow, (pad, pad))
    sh = sh.filter(ImageFilter.GaussianBlur(16))
    x = (W - rot.width) // 2; y = (H - rot.height) // 2
    canvas.alpha_composite(sh, (x - pad + 4, y - pad + 14))
    canvas.alpha_composite(rot, (x, y))
    return canvas.convert('RGB')


def save_webp(im: Image.Image, path: str) -> tuple[int, int]:
    for q in (88, 84, 80, 75, 70, 64, 58, 50):
        buf = io.BytesIO()
        im.save(buf, 'WEBP', quality=q, method=6)
        if buf.tell() <= MAX_BYTES:
            break
    with open(path, 'wb') as f:
        f.write(buf.getvalue())
    return buf.tell(), q


# ---------------------------------------------------------------- 4. 总览图


def font(size: int) -> ImageFont.FreeTypeFont:
    for p in ('/System/Library/Fonts/PingFang.ttc', '/System/Library/Fonts/STHeiti Medium.ttc',
              '/System/Library/Fonts/Hiragino Sans GB.ttc', '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'):
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except OSError:
                pass
    return ImageFont.load_default()


def overview(items: list[tuple[Letter, Image.Image, Image.Image]], path: str) -> None:
    cell_h = 420
    gap = 24
    cols = 2
    pairs = []
    for L, orig, done in items:
        o = orig.copy(); o.thumbnail((cell_h * 1.4, cell_h))
        d = done.copy(); d.thumbnail((cell_h * 1.4, cell_h))
        pairs.append((L, o, d))
    pair_w = max(o.width + d.width for _, o, d in pairs) + gap * 3
    head = 56
    rows = math.ceil(len(pairs) / cols)
    W = pair_w * cols + gap
    H = rows * (cell_h + head + gap) + gap + 70
    sheet = Image.new('RGB', (W, H), (24, 28, 40))
    dr = ImageDraw.Draw(sheet)
    dr.text((gap, 18), '手写信整理总览   左：原图   右：处理后（⚠ = 需要看看）', fill=(230, 230, 240), font=font(30))
    for i, (L, o, d) in enumerate(pairs):
        cx = gap + (i % cols) * pair_w
        cy = 70 + (i // cols) * (cell_h + head + gap)
        label = f'{L.num}  {L.name}'
        if L.ink:
            label += '  [只抠字迹]'
        if L.rotate:
            label += f'  [转 {L.rotate}°]'
        if L.bad:
            label = '⚠ ' + label
        dr.text((cx, cy + 6), label, fill=(255, 210, 120) if L.bad else (240, 240, 250), font=font(30))
        sheet.paste(o, (cx, cy + head))
        sheet.paste(d, (cx + o.width + gap, cy + head))
    sheet.save(path, quality=86)


# ---------------------------------------------------------------- 主流程


def parse_names(vals: list[str]) -> dict[str, int]:
    out = {}
    for v in vals:
        for item in re.split(r'[,，]', v):
            item = item.strip()
            if not item:
                continue
            if ':' in item:
                k, a = item.rsplit(':', 1)
                out[k.strip()] = int(a)
            else:
                out[item] = 90
    return out


def matches(L: Letter, key: str) -> bool:
    stem = os.path.splitext(os.path.basename(L.path))[0]
    return key == L.num or key == L.num.lstrip('0') or key in stem or (L.name and key in L.name)


def main() -> None:
    ap = argparse.ArgumentParser(description='整理手写信照片')
    ap.add_argument('--only', action='append', default=[], help='只处理这几封（逗号分隔）')
    ap.add_argument('--ink', action='append', default=[], help='这几封用「只抠字迹」模式')
    ap.add_argument('--rotate', action='append', default=[], help='这几封先转 90 度（名字:-90 = 逆时针）')
    ap.add_argument('--no-overview', action='store_true', help='不重画总览图')
    args = ap.parse_args()

    if not os.path.isdir(IN_DIR):
        sys.exit(f'没找到 {IN_DIR}')
    os.makedirs(OUT_DIR, exist_ok=True)
    letters = find_letters()

    ink_keys = set(parse_names(args.ink))
    rot_keys = parse_names(args.rotate)
    if os.path.exists(SETTINGS_FILE):
        with open(SETTINGS_FILE, encoding='utf-8-sig') as f:
            for line in f:
                p = line.split()
                if len(p) >= 2 and not p[0].startswith('#'):
                    if p[1] == 'ink':
                        ink_keys.add(p[0])
                    elif p[1] == 'rotate':
                        rot_keys[p[0]] = int(p[2]) if len(p) > 2 else 90
    for L in letters:
        L.ink = any(matches(L, k) for k in ink_keys)
        for k, a in rot_keys.items():
            if matches(L, k):
                L.rotate = a
    only = set(parse_names(args.only))
    todo = [L for L in letters if not only or any(matches(L, k) for k in only)]
    if not todo:
        sys.exit('没有要处理的信')

    report_lines = []
    for L in todo:
        img = load_rgb(L.path)
        if L.rotate:
            k = {90: 3, -90: 1, 270: 1, 180: 2, -180: 2}.get(L.rotate % 360 if L.rotate > 0 else L.rotate, 0)
            img = np.ascontiguousarray(np.rot90(img, k))
            L.notes.append(f'先转了 {L.rotate}°')
        paper = find_paper(img, L)
        if L.ink:
            L.bad = False  # 抠字迹模式不在乎纸边
            L.notes = [n for n in L.notes if '普通裁切' not in n]
            result = ink_only(paper, L)
        else:
            result, _ = clean(paper, L)
        final = compose(result, L)
        out = os.path.join(OUT_DIR, L.out_name + '.webp')
        size, q = save_webp(final, out)
        before = os.path.getsize(L.path)
        line = (f'{L.num}  {L.name:<8}  {os.path.basename(L.path)} {before / 1024:.0f}KB → '
                f'{os.path.basename(out)} {size / 1024:.0f}KB {final.width}×{final.height}  '
                f'{"⚠ " if L.bad else ""}{"；".join(L.notes)}')
        print(line)
        report_lines.append(line)

    with open(os.path.join(OUT_DIR, '报告.txt'), 'w', encoding='utf-8') as f:
        f.write('\n'.join(report_lines) + '\n')

    if not args.no_overview:
        # 总览图总是包含全部信（没重处理的读已有输出）
        items = []
        for L in letters:
            out = os.path.join(OUT_DIR, L.out_name + '.webp')
            if not os.path.exists(out):
                continue
            if L not in todo:
                L.bad = False
            items.append((L, Image.fromarray(load_rgb(L.path)), Image.open(out).convert('RGB')))
        overview(items, os.path.join(OUT_DIR, '总览.jpg'))
        print(f'总览图：{os.path.join(OUT_DIR, "总览.jpg")}')


if __name__ == '__main__':
    main()

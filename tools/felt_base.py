"""
毛毡板底图：把 decor.json 里 pieces（拍立得、车票、小票）原来的位置补成软木，
网页里这些小纸片单独做成能晃的部件，下面露出来的就是这张底图。

一般由 npm run decor:models 自动调用；手动：
  python3 tools/felt_base.py <项目文件夹> <decor 的 id>
软木样本取图里一块干净的区域（corkSample: [x0, y0, x1, y1]，像素，按 pixelSize 量），
随机平铺（每块随机翻转、羽化接缝）填进纸片的位置，图钉那一小圈保留原图。
输出 public/assets/decor/<id>-base.webp，并把路径写回 decor.json 的 base。
"""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

project, decor_id = sys.argv[1], sys.argv[2]
cfg_path = os.path.join(project, "public", "content", "decor.json")
cfg = json.load(open(cfg_path, encoding="utf-8"))
item = next(i for i in cfg["items"] if i["id"] == decor_id)
src = Image.open(os.path.join(project, "public", item["image"])).convert("RGB")
W, H = src.size
pw, ph = item.get("pixelSize", [W, H])
sx, sy = W / pw, H / ph
sc = lambda p: (p[0] * sx, p[1] * sy)

x0, y0, x1, y1 = item.get("corkSample", [20, 390, 230, 540])
sample = np.asarray(src.crop((int(x0 * sx), int(y0 * sy), int(x1 * sx), int(y1 * sy)))).astype(np.float32)
th, tw = sample.shape[:2]

# 随机平铺：一块块样本（随机翻转）依次叠上去，每块边缘羽化（不取平均，纹理保持清楚）
rng = np.random.default_rng(3)
cork = np.zeros((H, W, 3), np.float32) + sample.reshape(-1, 3).mean(0)
fy = np.minimum(np.arange(th), np.arange(th)[::-1]) / (th * 0.18)
fx = np.minimum(np.arange(tw), np.arange(tw)[::-1]) / (tw * 0.18)
feather = np.clip(np.minimum.outer(fy, fx), 0, 1)[..., None]
step_y, step_x = int(th * 0.7), int(tw * 0.7)
for oy in range(-th // 2, H, step_y):
    for ox in range(-tw // 2, W, step_x):
        t = sample
        if rng.random() < 0.5:
            t = t[:, ::-1]
        if rng.random() < 0.5:
            t = t[::-1]
        ox2, oy2 = ox + int(rng.integers(-15, 15)), oy + int(rng.integers(-15, 15))
        ya, yb = max(0, oy2), min(H, oy2 + th)
        xa, xb = max(0, ox2), min(W, ox2 + tw)
        if ya >= yb or xa >= xb:
            continue
        f = feather[ya - oy2 : yb - oy2, xa - ox2 : xb - ox2]
        cork[ya:yb, xa:xb] = cork[ya:yb, xa:xb] * (1 - f) + t[ya - oy2 : yb - oy2, xa - ox2 : xb - ox2] * f

# 要补的地方：每个纸片的四边形稍微放大一圈；图钉那一小圈保留原图
mask = Image.new("L", (W, H), 0)
d = ImageDraw.Draw(mask)
for p in item.get("pieces", []):
    pts = [sc(c) for c in p["corners"]]
    cx = sum(x for x, _ in pts) / 4
    cy = sum(y for _, y in pts) / 4
    d.polygon(pts, fill=255)
mask = mask.filter(ImageFilter.MaxFilter(13))  # 往外放大 6 像素，盖掉纸边的白线
d = ImageDraw.Draw(mask)
for p in item.get("pieces", []):
    px, py = sc(p["pin"])
    r = 20 * sx
    d.ellipse([px - r, py - r, px + r, py + r], fill=0)
m = np.asarray(mask.filter(ImageFilter.GaussianBlur(2))).astype(np.float32)[..., None] / 255
out = np.asarray(src).astype(np.float32) * (1 - m) + cork * m
img = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))

rel = f"assets/decor/{decor_id}-base.webp"
dst = os.path.join(project, "public", rel)
for q in (88, 82, 76, 70):
    img.save(dst, "WEBP", quality=q, method=6)
    if os.path.getsize(dst) <= 400 * 1024:
        break
print(f"[毛毡板] {decor_id} 底图 → public/{rel}（{os.path.getsize(dst) // 1024} KB）")
item["base"] = rel
json.dump(cfg, open(cfg_path, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
open(cfg_path, "a", encoding="utf-8").write("\n")

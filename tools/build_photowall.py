"""
Shuo's Spaceship · 照片墙生成脚本（在 Blender 里运行）

读 public/content/photos.json，在集合「照片墙-新」里生成整面照片墙：
  - 几根麻绳（rope_01…）横着拉在后墙上，自然下垂，两头钉在墙上（nail_01a / nail_01b…）
  - 每张照片一个槽位 photo_slot_XX（空物体，原点在木夹夹绳子的地方，网页里悬停 / 点亮时绕它晃），下面：
        clip_XX   小木夹
        frame_XX  白色细边相框（+ 薄背板）
        photo_XX  照片面：只放占位材质，真正的照片网页按 photos.json 加载；UV 铺满 0–1，图片正着放
        glow_XX   相框外面一圈，网页点亮时它发光（单独一个物体、单独材质）
    XX 和 photos.json 里照片的顺序一致。相框大小按这张照片自己的宽高比（aspect）做，照片不拉伸、不裁切。
  - 挂饰 charms（空物体）下面 charm_01…：星星 / 月亮 / 小星球 / 爱心，原点在挂点（网页里每颗轻轻摆）
  - 根物体「照片墙」（空物体，在房间原点）：tools/export_glb.py 认它，按房间坐标原样导出
旧的照片墙集合「照片墙」改名「旧-照片墙」并隐藏（不删），里面的物体名字前加「旧_」，免得和新的重名。
重复运行：先删掉上次生成的「照片墙-新」再重建。

排版规则（参数在 photos.json 的 wall / charms）：
  - 绳子条数 = ceil(照片数 / perRope 最多)，每条平均分；照片按 photos.json 顺序从上到下、从左到右
  - 照片长边 photoSize；一行太挤或上下放不下就自动缩小
  - 间距随机差一点、每张歪 ±tiltDeg 度（再顺着绳子的斜度歪一点），像手一张张挂上去的；seed 固定，所以每次生成一样
  - 范围 left~right、bottom~top（房间坐标，米）：最低的相框不低于 bottom（保险柜在 0.9 米以下，护墙板腰线约 1.05 米）

运行
  A. 命令行（不用打开 Blender）：
       Blender -b 文件.blend --python tools/build_photowall.py -- [--save 新文件.blend] [--render 文件夹]
  B. Blender 里（MCP 或 Scripting）：
       import runpy; runpy.run_path(".../tools/build_photowall.py", run_name="__main__", init_globals={"ARGS": ["--render", "/tmp/x"]})
  --render 文件夹：生成后渲染审核图（全景 + 近景），渲染时临时把照片贴上去看效果，存档里还是占位材质
"""

import json
import math
import os
import random
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
PROJECT = os.path.dirname(HERE)
PHOTOS_JSON = os.path.join(PROJECT, "public", "content", "photos.json")

NEW = "照片墙-新"
OLD = "旧-照片墙"
ROOT = "照片墙"

# 尺寸（米）
BORDER = 0.008  # 白色细边宽
FRAME_DEPTH = 0.006
GLOW = 0.006  # 外圈发光框宽
GLOW_DEPTH = 0.004
CLIP_DROP = 0.012  # 夹子夹住绳子的点到相框上沿
ROPE_OUT = 0.022  # 绳子离墙面
ROPE_R = 0.0026  # 麻绳半径
WALL_GAP = 0.004  # 相框背面离墙


def parse_args():
    argv = globals().get("ARGS")
    if argv is None:
        argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    opts = {"save": None, "render": None, "photos": PHOTOS_JSON}
    it = iter(argv)
    for a in it:
        if a in ("--save", "--render", "--photos"):
            opts[a[2:]] = next(it)
    return opts


# ---------------------------------------------------------------- 墙面

class Wall:
    """后墙（深蓝丝绒弧面软包）的表面：给 x、z 找墙上的点和朝房间里的法线"""

    def __init__(self):
        self.obj = next((o for o in bpy.data.objects if o.name.startswith("深蓝丝绒 · 弧面软包") and o.type == "MESH"), None)
        if self.obj:
            self.inv = self.obj.matrix_world.inverted()
        self.cache = {}

    def surface_y(self, x, z):
        """墙面在 (x, z) 处的 y（后墙在 −Y）。射线打软包；打不到（缝里）就按 7×6 米椭圆算"""
        key = (round(x, 3), round(z, 3))
        if key in self.cache:
            return self.cache[key]
        y = -3.0 * math.sqrt(max(0.0, 1 - (x / 3.5) ** 2)) + 0.02
        if self.obj:
            o = self.inv @ Vector((x, -1.0, z))
            d = (self.inv.to_3x3() @ Vector((0, -1, 0))).normalized()
            ok, loc, _n, _i = self.obj.ray_cast(o, d)
            if ok:
                y = (self.obj.matrix_world @ loc).y
        self.cache[key] = y
        return y

    def smooth_y(self, x, z):
        """取周围几个点的最大值（最靠房间里的），软包的凹缝不会让绳子钻进去"""
        return max(self.surface_y(x + dx, z) for dx in (-0.03, 0, 0.03))

    @staticmethod
    def normal(x, y):
        """椭圆墙（半轴 3.5 × 3）的法线，朝房间里，水平"""
        n = Vector((-x / 3.5 ** 2, -y / 3.0 ** 2, 0))
        return n.normalized()

    def point(self, x, z, out):
        y = self.smooth_y(x, z)
        n = self.normal(x, y)
        return Vector((x, y, z)) + n * out, n


# ---------------------------------------------------------------- 材质

def material(name, color, rough=0.6, metal=0.0, emit=None):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        nt.nodes.clear()
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(bsdf.outputs[0], out.inputs[0])
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if emit is not None:
        bsdf.inputs["Emission Color"].default_value = (*emit[0], 1)
        bsdf.inputs["Emission Strength"].default_value = emit[1]
    m.diffuse_color = (*color, 1)
    return m


def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def mats():
    return {
        "rope": material("照片墙 · 麻绳", srgb("#B59B6E"), 0.95),
        "nail": material("照片墙 · 银色钉子", srgb("#C9CDD3"), 0.3, 0.9),
        "clip": material("照片墙 · 原木夹子", srgb("#C49A6C"), 0.75),
        "spring": material("照片墙 · 夹子弹簧", srgb("#B8BCC2"), 0.35, 0.9),
        "frame": material("照片墙 · 白色细边", srgb("#F3F0E8"), 0.55),
        "glow": material("照片墙 · 发光外框", srgb("#E7D3A2"), 0.4, 0.3, emit=(srgb("#FFE2A8"), 0.0)),
        "photo": material("照片墙 · 照片占位", srgb("#CFCBC4"), 0.6),
        "star": material("照片墙 · 挂饰星星", srgb("#F4E6B8"), 0.35, 0.4),
        "moon": material("照片墙 · 挂饰月亮", srgb("#DCE1EA"), 0.3, 0.6),
        "planet": material("照片墙 · 挂饰小星球", srgb("#9FB6E0"), 0.5, 0.1),
        "ring": material("照片墙 · 挂饰星环", srgb("#E8D7A8"), 0.35, 0.5),
        "heart": material("照片墙 · 挂饰爱心", srgb("#E9A3A8"), 0.45),
        "thread": material("照片墙 · 挂线", srgb("#E7E2D8"), 0.9),
    }


# ---------------------------------------------------------------- 网格小工具

def new_obj(name, bm, mat, parent, coll):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    coll.objects.link(o)
    o.parent = parent
    return o


def empty(name, parent, coll, matrix=None):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = "PLAIN_AXES"
    e.empty_display_size = 0.03
    coll.objects.link(e)
    e.parent = parent
    if matrix is not None:
        e.matrix_world = matrix
    return e


def box(bm, cx, cy, cz, sx, sy, sz):
    m = Matrix.Translation((cx, cy, cz)) @ Matrix.Diagonal((sx, sy, sz, 1))
    bmesh.ops.create_cube(bm, size=1, matrix=m)


def ring_rect(bm, w, h, band, z0, z1, cy):
    """矩形框（中间空）：外 w × h，边宽 band，厚 z0~z1，中心 (0, cy)"""
    hw, hh = w / 2, h / 2
    box(bm, 0, cy + hh - band / 2, (z0 + z1) / 2, w, band, z1 - z0)
    box(bm, 0, cy - hh + band / 2, (z0 + z1) / 2, w, band, z1 - z0)
    box(bm, -hw + band / 2, cy, (z0 + z1) / 2, band, h - band * 2, z1 - z0)
    box(bm, hw - band / 2, cy, (z0 + z1) / 2, band, h - band * 2, z1 - z0)


def flat_shape(bm, pts, depth):
    """一圈 2D 点（x, y）挤出成薄片（正面朝 +Z）"""
    verts = [bm.verts.new((x, y, 0)) for x, y in pts]
    face = bm.faces.new(verts)
    res = bmesh.ops.extrude_face_region(bm, geom=[face])
    top = [v for v in res["geom"] if isinstance(v, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=top, vec=(0, 0, depth))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])


def star_pts(r_out, r_in):
    return [((r_out if k % 2 == 0 else r_in) * math.cos(math.pi / 2 + k * math.pi / 4),
             (r_out if k % 2 == 0 else r_in) * math.sin(math.pi / 2 + k * math.pi / 4)) for k in range(8)]


def moon_pts(r):
    pts = []
    for k in range(17):
        t = math.pi / 2 + k * math.pi / 16
        pts.append((r * math.cos(t), r * math.sin(t)))
    for k in range(15, 0, -1):
        t = math.pi / 2 + k * math.pi / 16
        pts.append((r * 0.42 * math.cos(t) - r * 0.08, r * math.sin(t)))
    return pts


def heart_pts(r):
    pts = []
    for k in range(32):
        t = 2 * math.pi * k / 32
        x = 16 * math.sin(t) ** 3
        y = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
        pts.append((x * r / 17, y * r / 17))
    return pts


# ---------------------------------------------------------------- 排版

def load_photos(path):
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    photos = []
    for p in data.get("photos", []):
        a = p.get("aspect")
        if not isinstance(a, (int, float)) or a <= 0:
            a = 4 / 3 if p.get("orientation") == "横" else 3 / 4
        photos.append({"aspect": float(a), "label": f"{p.get('date', '')} {p.get('show', '')}", "image": p.get("image", "")})
    return data, photos


def layout(photos, cfg):
    """每张照片：第几根绳子、沿绳子的 x、照片宽高、歪多少度。返回 (ropes, slots, 实际长边)"""
    rnd = random.Random(cfg.get("seed", 1211))
    left, right = cfg.get("left", -1.55), cfg.get("right", 1.55)
    top, bottom = cfg.get("top", 2.25), cfg.get("bottom", 1.1)
    per_min, per_max = (cfg.get("perRope") or [6, 8])[:2]
    sag = cfg.get("sag", 0.05)
    n = len(photos)
    rows = max(1, math.ceil(n / per_max))
    counts = [n // rows + (1 if r < n % rows else 0) for r in range(rows)]

    # 上下：每行的高度（绳子到下一根绳子）；照片 + 夹子 + 边框要放得下
    row_h = (top - bottom - sag) / rows
    frame_extra = CLIP_DROP + 2 * (BORDER + GLOW)
    long_side = min(cfg.get("photoSize", 0.2), row_h - frame_extra - 0.035)

    # 左右：最挤的那一行也要放得下（照片之间至少留 0.05 米）
    def size(p, L, k):
        a = p["aspect"]
        w, h = (L * a, L) if a <= 1 else (L, L / a)
        return w * k, h * k

    scales = [0.92 + rnd.random() * 0.14 for _ in photos]
    start = 0
    for c in counts:
        group = photos[start:start + c]
        need = sum(size(p, long_side, scales[start + i])[0] + 2 * (BORDER + GLOW) for i, p in enumerate(group)) + 0.06 * (c + 1)
        if need > right - left:
            long_side *= (right - left) / need
        start += c

    ropes, slots = [], []
    start = 0
    for r, c in enumerate(counts):
        z_top = top - r * row_h
        rope = {
            "z_left": z_top + (rnd.random() - 0.5) * 0.025,
            "z_right": z_top + (rnd.random() - 0.5) * 0.025,
            "sag": sag * (0.85 + rnd.random() * 0.3),
            "left": left + (rnd.random() - 0.5) * 0.06 + (0.05 if r % 2 else 0),
            "right": right + (rnd.random() - 0.5) * 0.06 - (0.05 if r % 2 == 0 else 0),
        }
        ropes.append(rope)
        group = photos[start:start + c]
        dims = [size(p, long_side, scales[start + i]) for i, p in enumerate(group)]
        widths = [w + 2 * (BORDER + GLOW) for w, _h in dims]
        span = rope["right"] - rope["left"] - 0.16  # 两头留出钉子和挂饰的位置
        gap = (span - sum(widths)) / (c + 1)
        # 间距随机差一点（总长不变）
        jit = [1 + (rnd.random() - 0.5) * 0.5 for _ in range(c + 1)]
        k = (gap * (c + 1)) / sum(jit)
        x = rope["left"] + 0.08
        for i, p in enumerate(group):
            x += jit[i] * k
            cx = x + widths[i] / 2
            x += widths[i]
            w, h = dims[i]
            slots.append({"row": r, "x": cx, "w": w, "h": h, "tilt": (rnd.random() * 2 - 1) * cfg.get("tiltDeg", 4)})
        start += c
    return ropes, slots, long_side


def rope_z(rope, x):
    u = (x - rope["left"]) / (rope["right"] - rope["left"])
    u = min(1, max(0, u))
    return rope["z_left"] + (rope["z_right"] - rope["z_left"]) * u - rope["sag"] * 4 * u * (1 - u)


def rope_slope(rope, x):
    e = 0.01
    return math.degrees(math.atan2(rope_z(rope, x + e) - rope_z(rope, x - e), 2 * e))


def slot_matrix(wall, x, z, out, tilt_deg):
    """墙上 (x, z) 处、离墙 out 的坐标系：本地 Z 朝房间里，Y 朝上，X 朝看墙的人的右手边；再绕 Z 歪 tilt 度"""
    p, n = wall.point(x, z, out)
    up = Vector((0, 0, 1))
    xa = up.cross(n).normalized()
    m = Matrix((xa, up, n)).transposed().to_4x4()
    m.translation = p
    return m @ Matrix.Rotation(math.radians(tilt_deg), 4, "Z")


# ---------------------------------------------------------------- 生成

def retire_old():
    old = bpy.data.collections.get(ROOT)
    if old is None or old.name == OLD:
        return
    old.name = OLD
    for o in old.all_objects:
        if not o.name.startswith("旧_"):
            o.name = "旧_" + o.name
    old.hide_viewport = True
    old.hide_render = True
    for lc in walk_layer(bpy.context.view_layer.layer_collection):
        if lc.collection == old:
            lc.exclude = True
    print(f"旧的照片墙集合改名「{OLD}」，已隐藏")


def walk_layer(lc):
    yield lc
    for c in lc.children:
        yield from walk_layer(c)


def clear_new():
    coll = bpy.data.collections.get(NEW)
    if coll:
        for o in list(coll.all_objects):
            data = o.data
            bpy.data.objects.remove(o, do_unlink=True)
            if data is not None and data.users == 0:
                (bpy.data.meshes if isinstance(data, bpy.types.Mesh) else bpy.data.curves).remove(data)
        bpy.data.collections.remove(coll)
    coll = bpy.data.collections.new(NEW)
    bpy.context.scene.collection.children.link(coll)
    return coll


def make_rope(name, rope, wall, coll, parent, M):
    """麻绳：先用曲线做出下垂的弧线（贴着弧形墙走），再转成网格（网页读不了曲线）"""
    cu = bpy.data.curves.new(name + "_curve", "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = ROPE_R
    cu.bevel_resolution = 2
    cu.use_fill_caps = True
    sp = cu.splines.new("POLY")
    steps = 64
    sp.points.add(steps)
    for k in range(steps + 1):
        x = rope["left"] + (rope["right"] - rope["left"]) * k / steps
        p, _n = wall.point(x, rope_z(rope, x), ROPE_OUT)
        sp.points[k].co = (*p, 1)
    tmp = bpy.data.objects.new(name + "_tmp", cu)
    coll.objects.link(tmp)
    bpy.context.view_layer.update()
    ev = tmp.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = bpy.data.meshes.new_from_object(ev)
    bpy.data.objects.remove(tmp, do_unlink=True)
    bpy.data.curves.remove(cu)
    me.name = name
    me.materials.clear()
    me.materials.append(M["rope"])
    for poly in me.polygons:
        poly.use_smooth = True
    o = bpy.data.objects.new(name, me)
    coll.objects.link(o)
    o.parent = parent
    return o


def make_nail(name, x, z, wall, coll, parent, M):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=12, radius1=0.0055, radius2=0.0055, depth=0.003,
                          matrix=Matrix.Translation((0, 0, 0.0015)))
    bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=0.0012, radius2=0.0012, depth=ROPE_OUT,
                          matrix=Matrix.Translation((0, 0, -ROPE_OUT / 2)))
    o = new_obj(name, bm, M["nail"], parent, coll)
    o.matrix_world = slot_matrix(wall, x, z, ROPE_OUT + ROPE_R, 0)
    return o


def make_slot(i, s, rope, wall, coll, parent, M):
    n = f"{i + 1:02d}"
    z = rope_z(rope, s["x"])
    tilt = s["tilt"] + rope_slope(rope, s["x"]) * 0.5 * -1  # 顺着绳子斜一点（本地 X 和世界 X 方向相反）
    slot = empty(f"photo_slot_{n}", parent, coll, slot_matrix(wall, s["x"], z, ROPE_OUT, tilt))
    slot.empty_display_type = "ARROWS"

    w, h = s["w"], s["h"]
    fw, fh = w + 2 * BORDER, h + 2 * BORDER
    cy = -CLIP_DROP - GLOW - fh / 2  # 相框中心（在夹子下面）
    back_z = -ROPE_OUT + WALL_GAP  # 相框背面离墙一点点

    # 白色细边 + 薄背板
    bm = bmesh.new()
    ring_rect(bm, fw, fh, BORDER, back_z, back_z + FRAME_DEPTH, cy)
    box(bm, 0, cy, back_z + 0.001, fw - 0.002, fh - 0.002, 0.002)
    frame = new_obj(f"frame_{n}", bm, M["frame"], slot, coll)

    # 照片面：一块平面，UV 铺满 0–1，正着放
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    zc = back_z + 0.0025
    vs = [bm.verts.new((x, y, zc)) for x, y in ((-w / 2, cy - h / 2), (w / 2, cy - h / 2), (w / 2, cy + h / 2), (-w / 2, cy + h / 2))]
    f = bm.faces.new(vs)
    for loop, (u, v) in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        loop[uv].uv = (u, v)
    photo = new_obj(f"photo_{n}", bm, M["photo"], slot, coll)

    # 外面一圈发光框（单独一个物体）
    bm = bmesh.new()
    ring_rect(bm, fw + 2 * GLOW, fh + 2 * GLOW, GLOW, back_z, back_z + GLOW_DEPTH, cy)
    glow = new_obj(f"glow_{n}", bm, M["glow"], slot, coll)

    # 小木夹：两片木头夹住绳子和相框上沿 + 一圈银色弹簧
    bm = bmesh.new()
    clip_h = CLIP_DROP + GLOW + 0.02
    cz = back_z + FRAME_DEPTH
    box(bm, 0, 0.012 - clip_h / 2, cz + 0.002, 0.009, clip_h, 0.004)
    box(bm, 0, 0.012 - clip_h / 2, cz + 0.007, 0.009, clip_h, 0.004)
    clip = new_obj(f"clip_{n}", bm, M["clip"], slot, coll)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=0.0035, radius2=0.0035, depth=0.011,
                          matrix=Matrix.Translation((0, 0.004, cz + 0.0045)) @ Matrix.Rotation(math.pi / 2, 4, "Y"))
    spring = new_obj(f"clip_{n}_spring", bm, M["spring"], clip, coll)
    for o in (frame, photo, glow, clip, spring):
        o.matrix_parent_inverse = Matrix.Identity(4)
    return slot


def make_charm(k, kind, x, rope, wall, coll, parent, M, rnd):
    n = f"{k + 1:02d}"
    z = rope_z(rope, x)
    pivot = empty(f"charm_{n}", parent, coll, slot_matrix(wall, x, z, ROPE_OUT, 0))
    drop = 0.018 + rnd.random() * 0.03
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=4, radius1=0.0006, radius2=0.0006, depth=drop,
                          matrix=Matrix.Translation((0, -drop / 2, 0)) @ Matrix.Rotation(math.pi / 2, 4, "X"))
    thread = new_obj(f"charm_{n}_thread", bm, M["thread"], pivot, coll)
    bm = bmesh.new()
    size = 0.022 + rnd.random() * 0.008
    cy = -drop - size
    if kind == "star":
        flat_shape(bm, [(x2, y2 + cy) for x2, y2 in star_pts(size, size * 0.38)], 0.005)
    elif kind == "moon":
        flat_shape(bm, [(x2, y2 + cy) for x2, y2 in moon_pts(size)], 0.005)
    elif kind == "heart":
        flat_shape(bm, [(x2, y2 + cy + size * 0.1) for x2, y2 in heart_pts(size * 0.85)], 0.005)
    else:  # planet：小球 + 一圈星环
        bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=size * 0.55, matrix=Matrix.Translation((0, cy, 0)))
    shape = new_obj(f"charm_{n}_{kind}", bm, M[kind], pivot, coll)
    shape.rotation_euler.z = (rnd.random() - 0.5) * 0.6
    parts = [thread, shape]
    if kind == "planet":
        bm = bmesh.new()  # 星环：一圈扁扁的锥面，斜着套在小球上
        bmesh.ops.create_cone(bm, cap_ends=False, segments=24, radius1=size * 1.0, radius2=size * 0.75, depth=0.0005,
                              matrix=Matrix.Translation((0, cy, 0)) @ Matrix.Rotation(1.25, 4, "X") @ Matrix.Rotation(0.3, 4, "Y"))
        ring = new_obj(f"charm_{n}_ring", bm, M["ring"], pivot, coll)
        parts.append(ring)
    for o in parts:
        o.matrix_parent_inverse = Matrix.Identity(4)
    return pivot


def build(opts):
    data, photos = load_photos(opts["photos"])
    if not photos:
        raise SystemExit("photos.json 里没有照片")
    cfg = data.get("wall", {})
    ccfg = data.get("charms", {})
    retire_old()
    coll = clear_new()
    M = mats()
    wall = Wall()
    root = empty(ROOT, None, coll, Matrix.Identity(4))
    root.empty_display_size = 0.2
    ropes, slots, L = layout(photos, cfg)

    for r, rope in enumerate(ropes):
        make_rope(f"rope_{r + 1:02d}", rope, wall, coll, root, M)
        make_nail(f"nail_{r + 1:02d}a", rope["left"], rope["z_left"], wall, coll, root, M)
        make_nail(f"nail_{r + 1:02d}b", rope["right"], rope["z_right"], wall, coll, root, M)
    for i, s in enumerate(slots):
        make_slot(i, s, ropes[s["row"]], wall, coll, root, M)

    # 挂饰：挑照片之间（和两头）的空当，一个空当最多一个
    rnd = random.Random(ccfg.get("seed", 7))
    kinds = ccfg.get("kinds", {"star": 9, "moon": 5, "planet": 3, "heart": 2})
    bag = [k for k, c in kinds.items() for _ in range(int(c))]
    rnd.shuffle(bag)
    gaps = []
    for r, rope in enumerate(ropes):
        row = [s for s in slots if s["row"] == r]
        edges = [rope["left"] + 0.05] + [x for s in row for x in (s["x"] - s["w"] / 2 - BORDER - GLOW, s["x"] + s["w"] / 2 + BORDER + GLOW)] + [rope["right"] - 0.05]
        for a, b in zip(edges[0::2], edges[1::2]):
            if b - a > 0.07:
                gaps.append((r, a, b))
    rnd.shuffle(gaps)
    charms_root = empty("charms", root, coll, Matrix.Identity(4))
    placed = 0
    for kind, (r, a, b) in zip(bag, gaps):
        x = a + (b - a) * (0.35 + rnd.random() * 0.3)
        make_charm(placed, kind, x, ropes[r], wall, coll, charms_root, M, rnd)
        placed += 1
    if placed < len(bag):
        print(f"⚠ 挂饰要 {len(bag)} 个，空当只够挂 {placed} 个")

    bpy.context.view_layer.update()
    lo = min(o.matrix_world.translation.z for o in coll.objects if o.name.startswith("photo_slot_"))
    low = min((o.matrix_world @ Vector(c)).z for o in coll.objects if o.name.startswith("glow_") for c in o.bound_box)
    print(f"照片 {len(slots)} 张，绳子 {len(ropes)} 根（每根 {[sum(1 for s in slots if s['row'] == r) for r in range(len(ropes))]} 张），"
          f"照片长边 {L * 100:.1f} 厘米，挂饰 {placed} 个；最低的相框下沿 {low:.3f} 米")
    return coll, photos


# ---------------------------------------------------------------- 审核图

def render_review(out_dir, photos):
    os.makedirs(out_dir, exist_ok=True)
    scene = bpy.context.scene
    # 渲染时临时把照片贴上去看效果（不存进文件）
    temp = []
    for i, p in enumerate(photos):
        o = bpy.data.objects.get(f"photo_{i + 1:02d}")
        path = os.path.join(PROJECT, "public", p["image"])
        if not o or not os.path.exists(path):
            continue
        m = bpy.data.materials.new(f"_预览_{i}")
        m.use_nodes = True
        nt = m.node_tree
        bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(path, check_existing=True)
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = 0.6
        o.data.materials[0] = m
        temp.append((o, m))

    cam_data = bpy.data.cameras.new("_照片墙审核")
    cam = bpy.data.objects.new("_照片墙审核", cam_data)
    scene.collection.objects.link(cam)
    saved_cam = scene.camera
    scene.camera = cam
    r = scene.render
    saved = (r.resolution_x, r.resolution_y, r.resolution_percentage, r.filepath)
    r.resolution_x, r.resolution_y, r.resolution_percentage = 1600, 1000, 100
    # 审核图用 EEVEE（快）；Cycles 渲整间屋子要十几分钟
    saved_engine = r.engine
    engines = [i.identifier for i in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    eevee = next((e for e in engines if e.startswith("BLENDER_EEVEE")), None)
    if eevee:
        r.engine = eevee

    def shot(name, loc, target, lens):
        cam.location = loc
        d = Vector(target) - Vector(loc)
        cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        cam_data.lens = lens
        r.filepath = os.path.join(out_dir, name)
        bpy.ops.render.render(write_still=True)
        print("渲染", r.filepath)

    try:
        shot("照片墙-新-全景.png", (0, 0.2, 1.6), (0, -3, 1.55), 20)
        shot("照片墙-新-正面.png", (0, -1.0, 1.68), (0, -3, 1.68), 22)
        shot("照片墙-新-近景.png", (0.35, -2.2, 1.85), (0.1, -3, 1.85), 35)
    finally:
        r.resolution_x, r.resolution_y, r.resolution_percentage, r.filepath = saved
        scene.camera = saved_cam
        r.engine = saved_engine
        bpy.data.objects.remove(cam, do_unlink=True)
        bpy.data.cameras.remove(cam_data)
        ph = bpy.data.materials.get("照片墙 · 照片占位")
        for o, m in temp:
            o.data.materials[0] = ph
            bpy.data.materials.remove(m)


def main():
    opts = parse_args()
    coll, photos = build(opts)
    if opts["save"]:
        bpy.ops.wm.save_as_mainfile(filepath=opts["save"], copy=True)
        print("已存成", opts["save"])
    if opts["render"]:
        render_review(opts["render"], photos)


if __name__ == "__main__":
    main()

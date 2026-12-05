"""
Shuo's Spaceship · 用代码在 Blender 里建相框（装饰 decor.json 里 type = frame 的每一项各建一个）

一般不用直接跑它：运行 `npm run decor:models`（scripts/build-decor-models.mjs）会调 Blender 跑这个脚本、
压缩模型、并把路径写回 decor.json。手动跑：
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python tools/build_frames.py -- \
      --project <项目文件夹> --out <导出文件夹> [--only frame-1,frame-2] [--blend 存一份.blend] [--preview 预览图文件夹]

每个相框：
  - 外框按图片真实比例算：画面宽 = decor.json 的 width，高 = width ÷ 图片宽高比；外面一圈白卡纸（mat）再一圈木框 / 银框
  - style: walnut = 胡桃木宽框（带线脚的弧面），silver = 银色细框
  - 卡纸内口是 45° 斜切（露出一圈更白的切面），画面略低于卡纸
  - 原点 = 相框背面正中（贴墙那面），正面朝 −Y（导出后朝网页 +Z）
部件名（网页会找）：picture（画面，UV 铺满 0–1，网页往上贴图）；其余 frame / mat / back 只陈列。

海报（type = poster）也在这里建：
  - 纸是一张细分网格，有一点点起伏、边缘微微翘；图片是抠好的透明底（撕边形状由图片决定）
  - mount: none（默认）= 纸直接贴在墙上（pins 那几处粘住、贴墙，别处微微鼓起）；
           clips = 四角（decor.json 的 pins，图片里 0~1 的位置）各一个银色小长尾夹，夹的地方纸贴墙；
           frame = 装进银色细框，下面垫白卡纸，纸浮在卡纸上一点点
"""

import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []


def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default


PROJECT = os.path.abspath(arg("--project", os.path.join(os.path.dirname(__file__), "..")))
OUT = os.path.abspath(arg("--out", os.path.join(PROJECT, "_inbox")))
ONLY = set(filter(None, (arg("--only", "") or "").split(",")))
BLEND = arg("--blend")
PREVIEW = arg("--preview")

# 两种框：线脚截面 [(从外沿往里多少米, 离墙多高)]，从背面外沿一路走到里口
STYLES = {
    "walnut": {
        "profile": [(0, 0), (0, 0.022), (0.003, 0.027), (0.008, 0.030), (0.014, 0.029), (0.018, 0.025), (0.021, 0.021),
                    (0.024, 0.023), (0.028, 0.023), (0.032, 0.018), (0.035, 0.013), (0.035, 0.006)],
        "mat": 0.035,
    },
    "wood": {  # 浅色木框（毛毡板）：方方的、边角倒圆
        "profile": [(0, 0), (0, 0.020), (0.002, 0.024), (0.006, 0.026), (0.022, 0.026), (0.026, 0.024), (0.028, 0.020), (0.028, 0.010)],
        "mat": 0.0,
    },
    "silver": {
        "profile": [(0, 0), (0, 0.013), (0.0015, 0.017), (0.0045, 0.019), (0.0085, 0.019), (0.011, 0.017), (0.012, 0.013), (0.012, 0.006)],
        "mat": 0.03,
    },
}
MAT_TOP = 0.006  # 卡纸正面离墙多高
BEVEL = 0.0025  # 卡纸内口斜切宽
PIC_DEPTH = MAT_TOP - BEVEL  # 画面离墙多高（比卡纸低一点）


def srgb(c):
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def material(name, color=(1, 1, 1), rough=0.6, metal=0.0, image_path=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*srgb(color), 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if image_path and os.path.exists(image_path):
        tex = m.node_tree.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(image_path, check_existing=True)
        m.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        m.node_tree.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
    m.use_backface_culling = False
    return m


def loft(name, profile, hw, hh, mat, uv_size=0.35):
    """把截面 profile 沿着半宽 hw、半高 hh 的长方形走一圈（四个角自动 45° 斜接）"""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new()
    signs = [(-1, -1), (1, -1), (1, 1), (-1, 1)]  # 左下 右下 右上 左上（X, Z）

    def pos(k, inset, depth):
        sx, sz = signs[k]
        return Vector((sx * (hw - inset), -depth, sz * (hh - inset)))

    lengths = [0.0]
    for a, b in zip(profile, profile[1:]):
        lengths.append(lengths[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    for k in range(4):
        k2 = (k + 1) % 4
        along_x = k % 2 == 0  # 下边、上边沿 X；左右两边沿 Z
        for i in range(len(profile) - 1):
            (i0, d0), (i1, d1) = profile[i], profile[i + 1]
            pts = [pos(k, i0, d0), pos(k2, i0, d0), pos(k2, i1, d1), pos(k, i1, d1)]
            vs = [bm.verts.new(p) for p in pts]
            f = bm.faces.new(vs)
            vv = [lengths[i], lengths[i], lengths[i + 1], lengths[i + 1]]
            for loop, p, v in zip(f.loops, pts, vv):
                u = p.x if along_x else p.z
                loop[uv].uv = (u / uv_size, v / uv_size * 3)
            f.smooth = True
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    o.data.materials.append(mat)
    split = o.modifiers.new("硬边", "EDGE_SPLIT")
    split.split_angle = math.radians(32)
    return o


def plane(name, w, h, depth, mat):
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new()
    pts = [(-w / 2, -depth, -h / 2), (w / 2, -depth, -h / 2), (w / 2, -depth, h / 2), (-w / 2, -depth, h / 2)]
    f = bm.faces.new([bm.verts.new(p) for p in pts])
    for loop, t in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        loop[uv].uv = t
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    o.data.materials.append(mat)
    return o


def build_frame(item, mats):
    style = STYLES.get(item.get("style"), STYLES["walnut"])
    img_path = os.path.join(PROJECT, "public", item["image"])
    img = bpy.data.images.load(img_path, check_existing=True)
    iw, ih = img.size
    aspect = iw / ih if iw and ih else 4 / 3
    pic_w = float(item.get("width", 0.3))
    pic_h = pic_w / aspect
    band = style["profile"][-1][0]
    mat_w = float(item["mat"]) if isinstance(item.get("mat"), (int, float)) else style["mat"]
    edge = band + mat_w + BEVEL  # 外沿到画面的距离
    hw, hh = pic_w / 2 + edge, pic_h / 2 + edge

    scene = bpy.context.scene
    root = bpy.data.objects.new(item["id"], None)
    scene.collection.objects.link(root)

    parts = []
    frame_mat = mats["walnut"] if item.get("style") != "silver" else mats["silver"]
    parts.append(loft("frame", style["profile"], hw, hh, frame_mat))
    # 卡纸：从框里口下面一点开始，平平地铺到画面边，再 45° 斜切下去
    mat_profile = [(band - 0.002, MAT_TOP), (band + mat_w, MAT_TOP), (edge, PIC_DEPTH)]
    parts.append(loft("mat", mat_profile, hw, hh, mats["mat"]))
    parts.append(plane("picture", pic_w, pic_h, PIC_DEPTH, mats["picture"]))
    # 背板：一块薄板挡住后面（从墙边看不到缝）
    parts.append(plane("back", hw * 2 - 0.002, hh * 2 - 0.002, 0.0008, mats["back"]))
    for o in parts:
        scene.collection.objects.link(o)
        o.parent = root
    print(f"[相框] {item['id']}：图片 {iw}×{ih}，画面 {pic_w:.3f}×{pic_h:.3f}，外框 {hw * 2:.3f}×{hh * 2:.3f} 米（{item.get('style', 'walnut')}）")
    return root


def hierarchy(root):
    return [root, *root.children_recursive]


def export(root, path):
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in hierarchy(root):
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        use_active_scene=True,
        export_apply=True,
        export_yup=True,
        export_cameras=False,
        export_lights=False,
        export_animations=False,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
    )


_preview_ready = False


def render_preview(root, item, path):
    global _preview_ready
    scene = bpy.context.scene
    # 只渲染这一个相框；画面临时贴上图片（不影响已经导出的 glb）
    for o in scene.objects:
        if o.type == "MESH":
            o.hide_render = o not in hierarchy(root)
    pic = next(o for o in hierarchy(root) if o.name.startswith("picture"))
    keep = pic.data.materials[0]
    pic.data.materials[0] = material("预览图", image_path=os.path.join(PROJECT, "public", item["image"]))
    if not _preview_ready:
        _setup_preview(scene)
        _preview_ready = True
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    pic.data.materials[0] = keep


def _setup_preview(scene):
    engines = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = 640, 480
    world = bpy.data.worlds.new("预览")
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.03, 0.05, 0.13, 1)
    scene.world = world
    key = bpy.data.objects.new("主光", bpy.data.lights.new("主光", "AREA"))
    key.data.energy = 60
    key.data.size = 1.5
    key.location = (0.8, -1.4, 0.9)
    key.rotation_euler = (math.radians(60), 0, math.radians(30))
    scene.collection.objects.link(key)
    cam = bpy.data.objects.new("相机", bpy.data.cameras.new("相机"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.location = (0.35, -0.9, 0.18)
    cam.rotation_euler = (Vector((0, 0, 0)) - cam.location).to_track_quat("-Z", "Y").to_euler()


# ------------------------------------------------------------------ 海报
POSTER_PINS = [(0.06, 0.08), (0.94, 0.08), (0.06, 0.92), (0.94, 0.92)]  # 图片里从左上量（0~1）


def paper(name, w, h, depth_fn, mat, nx=56):
    """细分的纸：depth_fn(u, v) = 这一点离墙多高（米）；UV (0,0) 在左下"""
    ny = max(8, round(nx * h / w))
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new()
    grid = [[bm.verts.new((-w / 2 + w * i / nx, -depth_fn(i / nx, j / ny), -h / 2 + h * j / ny)) for i in range(nx + 1)] for j in range(ny + 1)]
    for j in range(ny):
        for i in range(nx):
            f = bm.faces.new([grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]])
            for loop, (a, b) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))):
                loop[uv].uv = (a / nx, b / ny)
            f.smooth = True
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    o.data.materials.append(mat)
    return o


def rounded_box(name, sx, sy, sz, mat, bevel):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz))
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=3, affect="EDGES")
    for f in bm.faces:
        f.smooth = True
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    o.data.materials.append(mat)
    return o


def wire(name, pts, r, mat):
    """一根细钢丝，沿着 pts 弯"""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = r
    cu.bevel_resolution = 3
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts) - 1)
    for p, c in zip(sp.points, pts):
        p.co = (*c, 1)
    o = bpy.data.objects.new(name, cu)
    o.data.materials.append(mat)
    return o


def binder_clip(name, mat, depth):
    """银色小长尾夹（宽 4.4 厘米）：夹身压在纸角上，一根 U 形钢丝把手往外翻、平贴在夹身前面；
    原点 = 夹身中心，把手朝 +Z（朝纸角外面）；depth = 纸面离墙多高"""
    root = bpy.data.objects.new(name, None)
    W, H, T = 0.044, 0.026, 0.008
    body = rounded_box(name + "_body", W, T, H, mat, 0.0018)
    body.location = (0, -(depth + T / 2), 0)
    body.parent = root
    front = depth + T + 0.0012
    x0 = W / 2 - 0.004
    L = H * 0.85  # 把手翻出去多长
    pts = [(-x0, -(depth + T * 0.6), H / 2 - 0.002), (-x0, -front, H / 2 + L * 0.25), (-x0 * 0.9, -front, H / 2 + L * 0.7),
           (-x0 * 0.5, -front, H / 2 + L), (x0 * 0.5, -front, H / 2 + L), (x0 * 0.9, -front, H / 2 + L * 0.7),
           (x0, -front, H / 2 + L * 0.25), (x0, -(depth + T * 0.6), H / 2 - 0.002)]
    w_ = wire(name + "_wire", pts, 0.0016, mat)
    w_.parent = root
    return root, [body, w_]


def build_poster(item, mats):
    img_path = os.path.join(PROJECT, "public", item["image"])
    img = bpy.data.images.load(img_path, check_existing=True)
    iw, ih = img.size
    aspect = iw / ih if iw and ih else 4 / 3
    w = float(item.get("width", 0.5))
    h = w / aspect
    mount = item.get("mount", "none")
    pins = [tuple(p) for p in item.get("pins", [])] or POSTER_PINS
    pins_uv = [(u, 1 - v) for u, v in pins]  # 图片从上量 → UV 从下量

    def wave(u, v):
        return 0.5 + 0.5 * math.sin(2 * math.pi * (0.85 * u + 0.12)) * math.sin(math.pi * (1.15 * v + 0.08)) + 0.25 * math.sin(2 * math.pi * (1.7 * u - 0.9 * v))

    def edge_lift(u, v):
        e = min(u * w, (1 - u) * w, v * h, (1 - v) * h)
        return max(0.0, 1 - e / 0.05) ** 2

    scene = bpy.context.scene
    root = bpy.data.objects.new(item["id"], None)
    scene.collection.objects.link(root)
    parts = []

    if mount == "frame":
        style = STYLES["silver"]
        band = style["profile"][-1][0]
        margin = 0.03
        hw, hh = w / 2 + margin + band, h / 2 + margin + band
        parts.append(loft("frame", style["profile"], hw, hh, mats["silver"]))
        parts.append(plane("mat", hw * 2 - 0.004, hh * 2 - 0.004, 0.005, mats["mat"]))
        parts.append(plane("back", hw * 2 - 0.002, hh * 2 - 0.002, 0.0008, mats["back"]))
        parts.append(paper("picture", w, h, lambda u, v: 0.0075 + 0.0016 * wave(u, v) + 0.0025 * edge_lift(u, v), mats["picture"]))
        size = (hw * 2, hh * 2)
    else:
        def depth(u, v):
            d = 0.0022 + 0.0042 * wave(u, v) + 0.006 * edge_lift(u, v)
            near = max(math.exp(-(((u - pu) * w) ** 2 + ((v - pv) * h) ** 2) / 0.055 ** 2) for pu, pv in pins_uv)
            return d * (1 - near) + 0.0012 * near

        parts.append(paper("picture", w, h, depth, mats["picture"]))
        for k, (pu, pv) in enumerate(pins_uv if mount == "clips" else []):
            x, z = -w / 2 + w * pu, -h / 2 + h * pv
            clip, clip_parts = binder_clip(f"clip_{k + 1:02d}", mats["silver"], 0.0012)
            clip.location = (x, 0, z)
            # 夹子朝着自己那个角斜一点（上面两个夹口朝下，下面两个转过来夹口朝上）
            # 把手朝着自己那个角往外（左上角朝左上……），像是从外面把纸角夹住
            # （绕 Y 转 θ：+Z 转到 (sinθ, cosθ)）
            ang = (35 if z > 0 else 145) * (1 if x > 0 else -1)
            clip.rotation_euler = (0, math.radians(ang), 0)
            scene.collection.objects.link(clip)
            clip.parent = root
            for o in clip_parts:
                scene.collection.objects.link(o)
        size = (w, h)

    for o in parts:
        scene.collection.objects.link(o)
        o.parent = root
    # 钢丝是曲线：换成网格（导出更稳）
    deps = bpy.context.evaluated_depsgraph_get()
    for o in [c for c in root.children_recursive if c.type == "CURVE"]:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(deps))
        m = bpy.data.objects.new(o.name, me)
        m.parent, m.matrix_parent_inverse, m.location, m.rotation_euler = o.parent, o.matrix_parent_inverse.copy(), o.location.copy(), o.rotation_euler.copy()
        scene.collection.objects.link(m)
        bpy.data.objects.remove(o, do_unlink=True)
    print(f"[海报] {item['id']}：图片 {iw}×{ih}，纸 {w:.3f}×{h:.3f} 米，外形 {size[0]:.3f}×{size[1]:.3f}（{mount}）")
    return root


# ------------------------------------------------------------------ 毛毡板
BOARD_DEPTH = 0.007  # 软木面离墙多高（比木框低，像嵌在框里）


def piece(name, corners_uv, pin_uv, w, h, depth, mat, edge_mat):
    """一张拍立得 / 车票：四个角按图片里的位置（0~1，从左上量）摆在板上，UV 也是那四个角（贴原图正好对上）；
    原点 = 图钉位置（网页绕它晃），有一点点厚度（四边白纸边）"""
    to_xyz = lambda u, v, d: Vector((-w / 2 + w * u, -d, h / 2 - h * v))
    px, _, pz = to_xyz(*pin_uv, 0)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new()
    T = 0.0007
    top = [bm.verts.new(to_xyz(u, v, depth + T) - Vector((px, 0, pz))) for u, v in corners_uv]
    bot = [bm.verts.new(to_xyz(u, v, depth) - Vector((px, 0, pz))) for u, v in corners_uv]
    f = bm.faces.new(top[::-1])  # 朝 −Y（朝外）
    for loop in f.loops:
        k = top.index(loop.vert)
        u, v = corners_uv[k]
        loop[uv].uv = (u, 1 - v)
    f.material_index = 0
    for k in range(4):
        k2 = (k + 1) % 4
        side = bm.faces.new([top[k], top[k2], bot[k2], bot[k]])
        side.material_index = 1
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    me.materials.append(edge_mat)
    o = bpy.data.objects.new(name, me)
    o.location = (px, 0, pz)
    return o


def build_board(item, mats):
    img_path = os.path.join(PROJECT, "public", item["image"])
    img = bpy.data.images.load(img_path, check_existing=True)
    iw, ih = img.size
    aspect = iw / ih if iw and ih else 16 / 9
    w = float(item.get("width", 0.6))
    h = w / aspect
    style = STYLES["wood"]
    band = style["profile"][-1][0]
    hw, hh = w / 2 + band - 0.002, h / 2 + band - 0.002  # 木框里口压住软木边 2 毫米

    scene = bpy.context.scene
    root = bpy.data.objects.new(item["id"], None)
    scene.collection.objects.link(root)
    parts = [
        loft("frame", style["profile"], hw, hh, mats["wood"]),
        plane("picture", w, h, BOARD_DEPTH, mats["picture"]),
        plane("back", hw * 2 - 0.002, hh * 2 - 0.002, 0.0008, mats["back"]),
    ]
    pw, ph = item.get("pixelSize", [iw, ih])
    n = 0
    for k, p in enumerate(item.get("pieces", [])):
        corners = [(c[0] / pw, c[1] / ph) for c in p["corners"]]
        pin = (p["pin"][0] / pw, p["pin"][1] / ph)
        # 后面的叠在前面的上面一点点，不打架
        parts.append(piece(f"piece_{k + 1:02d}", corners, pin, w, h, BOARD_DEPTH + 0.0012 + 0.0009 * k, mats["piece"], mats["paper_edge"]))
        n += 1
    for o in parts:
        scene.collection.objects.link(o)
        o.parent = root
    print(f"[毛毡板] {item['id']}：图片 {iw}×{ih}，板 {w:.3f}×{h:.3f} 米，外框 {hw * 2:.3f}×{hh * 2:.3f}，单独能晃的纸片 {n} 张")
    return root


# ------------------------------------------------------------------ 开始
cfg = json.load(open(os.path.join(PROJECT, "public", "content", "decor.json"), encoding="utf-8"))
items = [i for i in cfg.get("items", []) if i.get("type") in ("frame", "poster", "board") and (not ONLY or i.get("id") in ONLY)]
if not items:
    print("[相框] decor.json 里没有要建的相框")
    sys.exit(0)

tex = os.path.join(PROJECT, "public", "assets", "textures")
mats = {
    "walnut": material("相框 · 胡桃木", rough=0.5, image_path=os.path.join(tex, "wood-walnut.webp")),
    "silver": material("相框 · 拉丝银", (0.78, 0.8, 0.84), rough=0.3, metal=1.0, image_path=os.path.join(tex, "metal-brushed.webp")),
    "mat": material("相框 · 白卡纸", (0.95, 0.945, 0.92), rough=0.95),
    "back": material("相框 · 背板", (0.42, 0.33, 0.24), rough=0.9),
    "picture": material("picture", (1, 1, 1), rough=0.8),
    "wood": material("毛毡板 · 浅色木", rough=0.6, image_path=os.path.join(PROJECT, "tools", "textures", "wood-light.png")),
    "piece": material("piece", (1, 1, 1), rough=0.75),
    "paper_edge": material("拍立得 · 纸边", (0.96, 0.955, 0.94), rough=0.8),
}
for o in list(bpy.context.scene.objects):
    bpy.data.objects.remove(o, do_unlink=True)
os.makedirs(OUT, exist_ok=True)
for n, item in enumerate(items):
    builder = {"poster": build_poster, "board": build_board}.get(item["type"], build_frame)
    root = builder(item, mats)
    path = os.path.join(OUT, f"模型-装饰-{item['id']}.glb")
    export(root, path)
    print(f"[相框] 已导出 {path}（{os.path.getsize(path) // 1024} KB）")
    if PREVIEW:
        os.makedirs(PREVIEW, exist_ok=True)
        render_preview(root, item, os.path.join(PREVIEW, f"{item['id']}.png"))
    root.location.x = n * 0.7  # 存 .blend 时一排摆开（导出时都在原点）

if BLEND:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.expanduser(BLEND))
    print(f"[相框] 已保存 {BLEND}")

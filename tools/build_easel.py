"""
Shuo's Spaceship · 用代码在 Blender 里建三脚画架（装饰 decor.json 里的 easel）

怎么运行（不用打开 Blender 界面）：
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python tools/build_easel.py -- \
      --glb _inbox/模型-画架.glb [--blend ~/Desktop/素材收集/blender/画架.blend] [--preview 预览图文件夹]

做什么：新建一个空场景，按下面的尺寸搭出画架，导出 glb（+Y 朝上、不压缩，之后用 scripts/lib/compress-model.mjs 压）。
  --blend   顺便存一份 .blend（以后想在 Blender 里手动改造型）
  --preview 渲染几张预览图

规格（Blender 坐标：Z 朝上，正面朝 −Y；原点 = 地面上竖杆正下方）：
  整体高约 1.55 米，前架往后仰 11°。部件名字（网页会找）：
    canvas       画布整体（空物体，原点在画布下沿正中；网页按图片比例把它在竖直方向拉伸）
    canvas_face  画布正面（单独材质，UV 铺满 0–1；网页往上贴图片）
    clamp        顶上的夹子（空物体；画布变高时网页把它往上挪）
  其余是木条、托板、铰链、螺丝之类，只陈列。
"""

import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []


def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default


GLB = arg("--glb")
BLEND = arg("--blend")
PREVIEW = arg("--preview")

# ------------------------------------------------------------------ 尺寸（米）
H = 1.55  # 前腿顶高（沿前架量）
LEAN = math.radians(11)  # 前架往后仰
SPLAY = 0.31  # 前腿脚到中线的距离
LEG = (0.036, 0.024)  # 前腿截面 宽 × 厚
MAST = (0.044, 0.03)  # 竖杆截面
TRAY_Z = 0.74  # 托板上沿高度（沿前架量）
CANVAS_W = 0.72
CANVAS_H = CANVAS_W / 1.6  # 模型里的画布按 16:10；网页按真实图片比例拉伸
CANVAS_T = 0.03
BACK_LEG_FOOT = 0.64  # 后腿脚到前面的距离

# ------------------------------------------------------------------ 新场景
scene = bpy.data.scenes.new("画架")
bpy.context.window.scene = scene if bpy.context.window else scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
coll = scene.collection


# ------------------------------------------------------------------ 贴图（代码画，导出时打包进 glb）
def make_image(name, w, h, pixels):
    img = bpy.data.images.new(name, w, h, alpha=False)
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = pixels
    img.pixels.foreach_set(rgba.ravel())
    img.pack()
    return img


def srgb_to_linear(c):
    c = np.asarray(c, dtype=np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


rng = np.random.default_rng(7)


def wood_pixels(w=256, h=1024):
    """浅色木纹：顺着长边（v 方向）的细纹 + 几处深一点的年轮带。返回 sRGB 0~1"""
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    warp = 6 * np.sin(y / h * 2 * np.pi * 1.3) + 3 * np.sin(y / h * 2 * np.pi * 4.7 + 1.1)
    xx = x + warp
    grain = np.zeros_like(xx)
    for _ in range(26):
        f = rng.uniform(0.05, 0.35)
        ph = rng.uniform(0, 6.28)
        grain += np.sin(xx * f + ph) * rng.uniform(0.2, 1.0)
    grain = grain / np.abs(grain).max()
    fine = rng.normal(0, 1, (h, w)).astype(np.float32)
    fine = (fine + np.roll(fine, 1, 0) + np.roll(fine, 2, 0) + np.roll(fine, 3, 0)) / 4  # 顺纹拉长的细碎
    base = np.array([0.93, 0.83, 0.67])  # 浅色榉木
    dark = np.array([0.76, 0.60, 0.42])
    t = np.clip(0.5 + 0.32 * grain + 0.08 * fine, 0, 1)[..., None]
    rings = (np.sin(xx * 0.045 + 2.0) > 0.93)[..., None] * 0.35
    col = base * (1 - t * 0.55) + dark * (t * 0.55)
    col = col * (1 - rings) + dark * rings
    return np.clip(col, 0, 1)


def cloth_pixels(w=256, h=256):
    """画布布面：细细的十字纹"""
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    weave = 0.5 + 0.25 * np.sin(x * 1.6) * np.sin(y * 1.6) + 0.1 * rng.normal(0, 1, (h, w))
    base = np.array([0.95, 0.935, 0.90])
    return np.clip(base * (0.93 + 0.07 * weave[..., None]), 0, 1)


wood_img = make_image("light_wood", 256, 1024, srgb_to_linear(wood_pixels()))
cloth_img = make_image("canvas_cloth", 256, 256, srgb_to_linear(cloth_pixels()))


def material(name, color=(1, 1, 1), rough=0.6, metal=0.0, image=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*srgb_to_linear(color), 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if image is not None:
        tex = m.node_tree.nodes.new("ShaderNodeTexImage")
        tex.image = image
        m.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return m


M_WOOD = material("画架 · 浅色木", rough=0.62, image=wood_img)
M_METAL = material("画架 · 拉丝银", (0.72, 0.75, 0.79), rough=0.32, metal=1.0)
M_CLOTH = material("画布 · 布面", rough=0.95, image=cloth_img)
M_BACK = material("画布 · 背面", (0.89, 0.86, 0.79), rough=0.97)
M_FACE = material("canvas_face", (1, 1, 1), rough=0.85)
M_RUBBER = material("画架 · 脚垫", (0.16, 0.16, 0.18), rough=0.8)


# ------------------------------------------------------------------ 造型工具
def new_obj(name, mesh, parent=None, mat=None):
    o = bpy.data.objects.new(name, mesh)
    coll.objects.link(o)
    if parent is not None:
        o.parent = parent
    if mat is not None:
        o.data.materials.append(mat)
    return o


def empty(name, parent=None, loc=(0, 0, 0)):
    o = bpy.data.objects.new(name, None)
    coll.objects.link(o)
    o.parent = parent
    o.location = loc
    return o


def bevel(o, width, segments=2):
    mod = o.modifiers.new("倒角", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    o.modifiers.new("平滑法线", "WEIGHTED_NORMAL").keep_sharp = True
    for p in o.data.polygons:
        p.use_smooth = True


def box_mesh(name, sx, sy, sz, uv_len=None):
    """以原点为中心的长方体；uv_len 给了就让贴图沿最长边按米铺（木纹不被拉长）"""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    uv = bm.loops.layers.uv.new()
    # 木纹方向 = 最长的那条边：v 沿它按米铺，u 用另外两个方向
    long_axis = max(range(3), key=lambda i: (sx, sy, sz)[i])
    others = [i for i in range(3) if i != long_axis]
    s = 1.0 / (uv_len or 1.0)
    for f in bm.faces:
        for loop in f.loops:
            p = loop.vert.co
            loop[uv].uv = ((p[others[0]] + p[others[1]]) * 3 + 0.5, p[long_axis] * s + 0.5)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return me


def beam(name, p0, p1, w, d, parent, mat=M_WOOD, bev=0.004):
    """从 p0 到 p1 的方木条（截面 w × d，d 是前后方向的厚度）"""
    p0, p1 = Vector(p0), Vector(p1)
    length = (p1 - p0).length
    o = new_obj(name, box_mesh(name, w, d, length, uv_len=1.2), parent, mat)
    direction = (p1 - p0).normalized()
    # 让木条的 Z 对准方向，同时尽量保持厚度朝前后（Y）
    z = direction
    x = Vector((0, 1, 0)).cross(z)
    if x.length < 1e-4:
        x = Vector((1, 0, 0))
    x.normalize()
    y = z.cross(x)
    rot = Matrix((x, y, z)).transposed().to_4x4()
    o.matrix_basis = Matrix.Translation((p0 + p1) / 2) @ rot
    bevel(o, bev)
    return o


def block(name, size, loc, parent, mat=M_WOOD, bev=0.004):
    o = new_obj(name, box_mesh(name, *size, uv_len=1.0), parent, mat)
    o.location = loc
    bevel(o, bev)
    return o


def cylinder(name, r, depth, loc, parent, mat=M_METAL, axis="Y", verts=20):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=verts, radius1=r, radius2=r, depth=depth)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = new_obj(name, me, parent, mat)
    o.location = loc
    if axis == "Y":
        o.rotation_euler = (math.pi / 2, 0, 0)
    elif axis == "X":
        o.rotation_euler = (0, math.pi / 2, 0)
    for p in o.data.polygons:
        p.use_smooth = True
    o.data.shade_auto_smooth() if hasattr(o.data, "shade_auto_smooth") else None
    return o


def wing_nut(name, loc, parent):
    """银色蝶形螺母：一根短轴 + 两片小翅膀"""
    g = empty(name, parent, loc)
    cylinder(name + "_axis", 0.009, 0.03, (0, 0.015, 0), g)
    cylinder(name + "_hub", 0.014, 0.012, (0, 0.03, 0), g)
    for s in (-1, 1):
        w = block(name + ("_wing_l" if s < 0 else "_wing_r"), (0.022, 0.006, 0.016), (s * 0.02, 0.03, 0.004), g, M_METAL, 0.002)
        w.rotation_euler = (0, s * 0.35, 0)
    return g


# ------------------------------------------------------------------ 搭画架
root = empty("画架")
front = empty("front", root)
front.rotation_euler = (-LEAN, 0, 0)  # 顶往后（+Y）仰

# 前腿：脚叉开，顶收在竖杆两边
for s, nm in ((-1, "leg_l"), (1, "leg_r")):
    beam(nm, (s * SPLAY, 0, 0), (s * 0.05, 0, H), *LEG, front)
    foot = block(nm + "_foot", (0.04, 0.03, 0.012), (s * SPLAY, 0, 0.006), front, M_RUBBER, 0.003)

# 竖杆（在两腿后面一点），上面一排调高度的小孔
MAST_Y = 0.026
beam("mast", (0, MAST_Y, 0.16), (0, MAST_Y, H + 0.04), *MAST, front)
for i in range(11):
    z = 0.95 + i * 0.05
    hole = cylinder(f"mast_hole_{i:02d}", 0.0045, 0.004, (0, MAST_Y - MAST[1] / 2 + 0.0005, z), front, M_RUBBER, verts=12)

# 顶上：两条前腿和竖杆用一块小木块 + 螺丝连在一起
block("top_cap", (0.14, 0.05, 0.045), (0, 0.012, H - 0.03), front)
cylinder("top_bolt", 0.007, 0.07, (0, 0.01, H - 0.03), front, M_METAL, axis="Y")


def leg_x(z):
    return SPLAY + (0.05 - SPLAY) * (z / H)


# 横撑：下面一根
cz = 0.3
beam("brace", (-leg_x(cz), 0, cz), (leg_x(cz), 0, cz), 0.024, 0.02, front)
for s in (-1, 1):
    cylinder(f"brace_bolt_{'l' if s < 0 else 'r'}", 0.0055, 0.03, (s * leg_x(cz), -0.004, cz), front, M_METAL, axis="Y", verts=12)

# 托板：一块横板 + 前挡边 + 后面卡在竖杆上的滑块和蝶形螺母
TRAY_W = 0.86
tray = block("tray", (TRAY_W, 0.095, 0.022), (0, -0.03, TRAY_Z - 0.011), front)
block("tray_lip", (TRAY_W, 0.012, 0.034), (0, -0.074, TRAY_Z + 0.006), front)
block("tray_slider", (0.07, 0.06, 0.1), (0, MAST_Y + 0.004, TRAY_Z - 0.06), front)
wing_nut("tray_knob", (0, MAST_Y + 0.034, TRAY_Z - 0.06), front)
for s in (-1, 1):  # 托板下的两根斜撑
    beam(f"tray_strut_{'l' if s < 0 else 'r'}", (s * 0.03, MAST_Y - 0.01, TRAY_Z - 0.1), (s * 0.3, -0.05, TRAY_Z - 0.022), 0.016, 0.014, front)

# 画布：一个空物体 canvas（原点在下沿正中）下面放布面、正面、背后的木框和钉子
CANVAS_Y = -0.03  # 画布中线（前后）
canvas = empty("canvas", front, (0, CANVAS_Y, TRAY_Z + 0.001))
body = new_obj("canvas_body", box_mesh("canvas_body", CANVAS_W, CANVAS_T, CANVAS_H, uv_len=0.4), canvas, M_CLOTH)
body.location = (0, 0, CANVAS_H / 2)
bevel(body, 0.006, 3)

# 正面：一块平面，UV 铺满 0–1（网页贴图）
bm = bmesh.new()
fw, fh = CANVAS_W - 0.006, CANVAS_H - 0.006
vs = [bm.verts.new(v) for v in ((-fw / 2, 0, 0), (fw / 2, 0, 0), (fw / 2, 0, fh), (-fw / 2, 0, fh))]
f = bm.faces.new(vs)
uvl = bm.loops.layers.uv.new()
for loop, uv in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
    loop[uvl].uv = uv
bm.normal_update()
me = bpy.data.meshes.new("canvas_face")
bm.to_mesh(me)
bm.free()
face = new_obj("canvas_face", me, canvas, M_FACE)
face.location = (0, -CANVAS_T / 2 - 0.0008, 0.003)
# 法线朝 −Y（正面）
if face.data.polygons[0].normal.y > 0:
    face.data.flip_normals()

# 背面：撑布的木框（四边 + 一根中撑）+ 一圈小钉
bt = 0.018
by = CANVAS_T / 2 - 0.004
back = empty("canvas_back", canvas)
for nm, size, loc in (
    ("stretcher_top", (CANVAS_W - 0.02, bt, 0.04), (0, by, CANVAS_H - 0.03)),
    ("stretcher_bottom", (CANVAS_W - 0.02, bt, 0.04), (0, by, 0.03)),
    ("stretcher_left", (0.04, bt, CANVAS_H - 0.02), (-CANVAS_W / 2 + 0.03, by, CANVAS_H / 2)),
    ("stretcher_right", (0.04, bt, CANVAS_H - 0.02), (CANVAS_W / 2 - 0.03, by, CANVAS_H / 2)),
    ("stretcher_mid", (0.03, bt, CANVAS_H - 0.06), (0, by, CANVAS_H / 2)),
):
    block(nm, size, loc, back, M_WOOD, 0.002)
back_cloth = block("canvas_back_fold", (CANVAS_W - 0.004, 0.002, CANVAS_H - 0.004), (0, CANVAS_T / 2 + 0.0015, CANVAS_H / 2), back, M_BACK, 0.0)
n = 0
for i in range(9):
    for z in (0.012, CANVAS_H - 0.012):
        x = -CANVAS_W / 2 + 0.05 + i * (CANVAS_W - 0.1) / 8
        block(f"staple_{n:02d}", (0.012, 0.002, 0.0025), (x, by + bt / 2 + 0.001, z), back, M_METAL, 0.0)
        n += 1

# 顶上的夹子：空物体 clamp（网页画布变高时把它往上挪），下面一块压住画布上沿的木块 + 蝶形螺母
clamp = empty("clamp", front, (0, 0, TRAY_Z + CANVAS_H + 0.002))
block("clamp_block", (0.12, 0.085, 0.034), (0, -0.002, 0.016), clamp)
block("clamp_lip", (0.1, 0.012, 0.03), (0, CANVAS_Y - CANVAS_T / 2 - 0.007, 0.0), clamp)
wing_nut("clamp_knob", (0, MAST_Y + 0.02, 0.016), clamp)

# 后腿：从竖杆上部的铰链斜撑到身后地上；中间一根木条撑在竖杆和后腿之间
bpy.context.view_layer.update()
hinge_local = Vector((0, MAST_Y + MAST[1] / 2 + 0.012, H - 0.1))
hinge = front.matrix_world @ hinge_local
cylinder("hinge", 0.012, 0.06, tuple(hinge), root, M_METAL, axis="X")
foot_back = Vector((0, BACK_LEG_FOOT, 0))
beam("leg_back", hinge + Vector((0, 0.01, -0.01)), foot_back, 0.034, 0.024, root)
block("leg_back_foot", (0.03, 0.04, 0.012), (0, BACK_LEG_FOOT, 0.006), root, M_RUBBER, 0.003)
stay_front = front.matrix_world @ Vector((0, MAST_Y + MAST[1] / 2, 0.55))
t = (stay_front.z) / hinge.z
stay_back = hinge.lerp(foot_back, 1 - t)
beam("stay", stay_front, stay_back, 0.02, 0.012, root)

bpy.context.view_layer.update()

# ------------------------------------------------------------------ 检查尺寸
mins = Vector((1e9, 1e9, 1e9))
maxs = Vector((-1e9, -1e9, -1e9))
for o in scene.objects:
    if o.type != "MESH":
        continue
    for c in o.bound_box:
        w = o.matrix_world @ Vector(c)
        mins = Vector(map(min, mins, w))
        maxs = Vector(map(max, maxs, w))
print(f"[画架] 外框：宽 {maxs.x - mins.x:.2f} 深 {maxs.y - mins.y:.2f} 高 {maxs.z - mins.z:.2f}；最低点 z = {mins.z:.3f}")

# ------------------------------------------------------------------ 导出 / 保存 / 预览
if GLB:
    os.makedirs(os.path.dirname(os.path.abspath(GLB)), exist_ok=True)
    for o in scene.objects:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.abspath(GLB),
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
    print(f"[画架] 已导出 {GLB}（{os.path.getsize(GLB) // 1024} KB）")

if BLEND:
    path = os.path.expanduser(BLEND)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for s in list(bpy.data.scenes):
        if s != scene:
            bpy.data.scenes.remove(s)
    bpy.ops.wm.save_as_mainfile(filepath=path)
    print(f"[画架] 已保存 {path}")

if PREVIEW:
    os.makedirs(PREVIEW, exist_ok=True)
    scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items] else "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = 700, 900
    world = bpy.data.worlds.new("预览")
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.08, 0.1, 0.18, 1)
    bg.inputs["Strength"].default_value = 1.0
    scene.world = world
    sun = bpy.data.objects.new("太阳", bpy.data.lights.new("太阳", "SUN"))
    sun.data.energy = 3.5
    sun.rotation_euler = (math.radians(50), 0, math.radians(-30))
    coll.objects.link(sun)
    fill = bpy.data.objects.new("补光", bpy.data.lights.new("补光", "AREA"))
    fill.data.energy = 120
    fill.data.size = 2
    fill.location = (1.5, -2.0, 2.0)
    fill.rotation_euler = (math.radians(55), 0, math.radians(35))
    coll.objects.link(fill)
    cam = bpy.data.objects.new("相机", bpy.data.cameras.new("相机"))
    coll.objects.link(cam)
    scene.camera = cam
    target = Vector((0, 0.1, 0.8))
    for name, eye in (("front", (0.6, -2.6, 1.3)), ("side", (2.5, 0.3, 1.1)), ("back", (-1.6, 2.2, 1.4))):
        cam.location = eye
        cam.rotation_euler = (target - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
        cam.data.lens = 40
        scene.render.filepath = os.path.join(PREVIEW, f"easel-{name}.png")
        bpy.ops.render.render(write_still=True)
    print(f"[画架] 预览图在 {PREVIEW}")

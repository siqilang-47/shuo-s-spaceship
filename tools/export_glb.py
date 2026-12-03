"""
Shuo's Spaceship · Blender 标准导出脚本（模型 → _inbox/模型-<中文名>.glb）

做什么
  1. 在当前场景里找“物件根”：名字（去掉 .001 这种后缀）等于 docs/SCENE_SPEC.md 第 4 节里的中文名，
     或者是「房间」。根和它下面所有子物体算一个模型。
  2. 逐个检查（任何一条“问题”不通过，这个物件就不导出）：
       - 每个网格都有材质，材质的输出直接接 Principled BSDF（网页只认这种）
       - 第 5、6 节要求的部件名都在（screen / face / face_1.. / platter / tonearm / door /
         window / head / tail / window_glass / 电视墙的 screen_01…screen_07），贴图部件（screen、face）要有 UV
       - 没有灯光、相机、曲线、文字这类网页读不了的东西；没有被隐藏的子物体
       - 修改器在视图里和渲染里开关一致（导出按视图里的效果应用）
     还会给出“提醒”（不挡导出）：尺寸和规格差太多（网页会整体缩放）、底面不在原点、文件太大。
  3. 导出：临时把根放回原点、转角归零（= 资产规格：底面中心在原点、正面朝 −Y），
     应用修改器、+Y 朝上、Draco 压缩，写到 <项目>/_inbox/模型-<中文名>.glb，然后把根放回原处。
     **不改任何造型和材质**，修改器只在导出的那份里应用，场景本身不动。

之后在项目里运行 npm run inbox：它会把 Draco 解开、换成网页用的 meshopt 压缩，放进 public/assets/models。

怎么运行
  A. Blender 里：Scripting 工作区 → 打开这个文件 → Run Script（导出当前场景里认得的全部物件）
  B. 通过 MCP（execute_code）：
       import runpy
       runpy.run_path("/Users/.../shuo-spaceship/tools/export_glb.py", run_name="__main__",
                      init_globals={"ARGS": ["--only", "电脑,椅子", "--check"]})
  C. 命令行：blender 文件.blend -b --python tools/export_glb.py -- --only 书桌 --check

参数
  --only 名字1,名字2   只处理这几个（中文名）
  --check              只检查，不导出
  --out 文件夹         导出到别的文件夹（默认 <项目>/_inbox）
"""

import math
import os
import re
import sys

import bpy
from mathutils import Matrix, Vector

# ---------------------------------------------------------------- 规格（摘自 docs/SCENE_SPEC.md）

# 中文名 → (id, 宽, 高, 深)。宽 = Blender X，高 = Blender Z，深 = Blender Y。单位米。
# 不在这里的不导出：台历（网页直接用整张台历图，不要模型）、台灯（已经不要了）。
SPEC = {
    "书桌": ("desk", 2.10, 0.75, 0.71),
    "电脑": ("computer", 0.44, 0.41, 0.58),
    "双城之战手稿": ("manuscript", 0.44, 0.01, 0.40),
    "笔": ("pen", 0.15, 0.012, 0.012),
    "少年新知杂志": ("magazine", 0.24, 0.04, 0.23),
    "黑猫水杯": ("mug", 0.08, 0.10, 0.08),
    "椅子": ("chair", 0.44, 0.77, 0.42),
    "驾驶舱窗": ("cockpit-window", None, None, None),
    "专辑架": ("album-shelf", 0.90, 1.30, 0.34),
    "矮柜": ("record-cabinet", 1.02, 0.62, 0.47),
    "黑胶唱片机": ("record-player", 0.50, 0.13, 0.38),
    "电视墙": ("tvwall", 1.40, 1.60, 0.50),
    "丝绒小凳": ("velvet-stool", 0.36, 0.45, 0.36),
    "信件和信箱": ("mailbox", 0.32, 0.44, 0.17),
    "照片墙": ("photo-wall", None, None, None),
    "黑猫和猫粮盆": ("cat", None, None, None),  # 占位只量猫碗，带猫的模型一定比它大，不比尺寸
    "猫窝": ("cat-bed", 0.50, 0.11, 0.50),
    "保险柜": ("safe", 0.53, 0.60, 0.46),
    "吧台": ("bar", 2.50, 1.85, 0.58),
    "房间": ("room", None, None, None),
}

# 中文名 → 必须有的部件。每一项是“几个写法里有一个就行”。
REQUIRED_PARTS = {
    "电脑": [["screen"]],
    "双城之战手稿": [["face_1", "face"], ["face_2"], ["face_3"]],
    "少年新知杂志": [["face"]],
    "黑胶唱片机": [["platter"], ["tonearm"]],
    "保险柜": [["door"]],
    "电视墙": [[f"screen_{i:02d}"] for i in range(1, 8)],  # 7 块屏幕；喇叭 speaker_cone_* 可有可无
    "黑猫和猫粮盆": [["head"], ["tail"]],
    "房间": [["window_glass"]],
}
TEXTURED_PARTS = {"screen", "face", "face_1", "face_2", "face_3", *(f"screen_{i:02d}" for i in range(1, 8))}  # 网页会换贴图，需要 UV
ROOM_GLASS_COUNT = 3  # 大窗 + 两个圆舷窗

SIZE_TOLERANCE = 0.10  # 网页缩放比例离 1 超过 10% 就提醒
MAX_MB = 5.0

DRACO = dict(
    export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=6,
    export_draco_position_quantization=14,
    export_draco_normal_quantization=10,
    export_draco_texcoord_quantization=12,
    export_draco_color_quantization=10,
    export_draco_generic_quantization=12,
)

# ---------------------------------------------------------------- 小工具

SUFFIX = re.compile(r"\.\d{3}$")


def base_name(name):
    """Blender 重名后缀去掉：door.001 → door"""
    return SUFFIX.sub("", name)


def part_key(name):
    """和网页 findPart 一样的认法：不分大小写，.001 / _1 这类后缀也认"""
    return base_name(name).lower()


def part_matches(obj_name, want):
    n = part_key(obj_name)
    return re.fullmatch(re.escape(want) + r"(_\d+)?", n) is not None and not (
        # face_2 不能被当成 face（face 的 _数字 后缀只在没有专门名字时算）
        want == "face" and re.fullmatch(r"face_[123]", n)
    )


def project_dir():
    here = globals().get("__file__")
    if here and os.path.basename(os.path.dirname(os.path.abspath(here))) == "tools":
        return os.path.dirname(os.path.dirname(os.path.abspath(here)))
    return os.environ.get("SHUO_PROJECT", os.path.expanduser("~/Desktop/shuo-spaceship"))


def parse_args():
    args = globals().get("ARGS")
    if args is None:
        args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    opts = {"only": None, "check": False, "out": None}
    i = 0
    while i < len(args):
        a = args[i]
        if a == "--only":
            opts["only"] = [s.strip() for s in args[i + 1].split(",") if s.strip()]
            i += 1
        elif a == "--check":
            opts["check"] = True
        elif a == "--out":
            opts["out"] = args[i + 1]
            i += 1
        i += 1
    return opts


def find_roots(scene):
    """场景里认得的物件根：没有父物体、名字（去后缀）在 SPEC 里"""
    roots = {}
    for o in scene.objects:
        if o.parent is None and base_name(o.name) in SPEC:
            name = base_name(o.name)
            if name in roots:
                roots[name].append(o)
            else:
                roots[name] = [o]
    return roots


def surface_is_principled(mat):
    if not mat.use_nodes or not mat.node_tree:
        return False, "没有用节点"
    outs = [n for n in mat.node_tree.nodes if n.type == "OUTPUT_MATERIAL"]
    if not outs:
        return False, "没有材质输出节点"
    out = next((n for n in outs if n.is_active_output), outs[0])
    links = out.inputs["Surface"].links
    if not links:
        return False, "材质输出的 Surface 没接东西"
    src = links[0].from_node
    if src.type != "BSDF_PRINCIPLED":
        return False, f"材质输出接的是「{src.name}」（{src.type}），不是 Principled BSDF"
    return True, ""


def local_bbox(root, objs, depsgraph):
    """所有网格在根自己的坐标里（根放回原点后）的外框"""
    inv = root.matrix_world.inverted()
    lo = Vector((math.inf,) * 3)
    hi = Vector((-math.inf,) * 3)
    for o in objs:
        if o.type != "MESH":
            continue
        ev = o.evaluated_get(depsgraph)
        m = inv @ ev.matrix_world
        for c in ev.bound_box:
            p = m @ Vector(c)
            lo = Vector(map(min, lo, p))
            hi = Vector(map(max, hi, p))
    return lo, hi


# ---------------------------------------------------------------- 检查

def check(name, root, objs, depsgraph):
    problems, notes = [], []
    meshes = [o for o in objs if o.type == "MESH"]
    if not meshes:
        problems.append("里面一个网格都没有")

    for o in objs:
        if o.type not in ("MESH", "EMPTY"):
            problems.append(f"「{o.name}」是 {o.type}（灯光/相机/曲线/文字网页读不了，删掉或转成网格）")
        if o.hide_get() or o.hide_viewport:
            problems.append(f"「{o.name}」被隐藏了（要的话取消隐藏，不要就删掉）")
        for m in o.modifiers:
            if m.show_viewport != m.show_render:
                problems.append(f"「{o.name}」的修改器「{m.name}」视图里和渲染里开关不一样（导出按视图里的算）")

    for o in meshes:
        if not o.material_slots or all(s.material is None for s in o.material_slots):
            problems.append(f"「{o.name}」没有材质")
            continue
        used = {p.material_index for p in o.data.polygons}
        for i, s in enumerate(o.material_slots):
            if s.material is None:
                if i in used:
                    problems.append(f"「{o.name}」第 {i + 1} 个材质槽是空的")
                continue
            ok, why = surface_is_principled(s.material)
            if not ok:
                problems.append(f"「{o.name}」的材质「{s.material.name}」：{why}")

    # 部件名
    for options in REQUIRED_PARTS.get(name, []):
        hits = [o for o in objs if any(part_matches(o.name, w) for w in options)]
        label = " 或 ".join(options)
        if not hits:
            problems.append(f"缺少部件「{label}」（docs/SCENE_SPEC.md 第 5、6 节）")
            continue
        for h in hits:
            if part_key(h.name) in TEXTURED_PARTS or any(w in TEXTURED_PARTS for w in options):
                if h.type == "MESH" and not h.data.uv_layers:
                    problems.append(f"贴图部件「{h.name}」没有 UV（网页要往上贴图）")
                elif h.type != "MESH":
                    problems.append(f"贴图部件「{h.name}」不是网格")
    if name == "房间":
        glass = [o for o in objs if part_matches(o.name, "window_glass")]
        glass_meshes = [o for g in glass for o in ([g] + list(g.children_recursive)) if o.type == "MESH"]
        if glass and len(glass_meshes) < ROOM_GLASS_COUNT:
            notes.append(f"window_glass 只有 {len(glass_meshes)} 块玻璃（规格是 {ROOM_GLASS_COUNT} 块：大窗 + 两个圆舷窗）")

    # 同一个部件名出现两次：网页只认第一个
    seen = {}
    for o in objs:
        for w in ("screen", "face", "face_1", "face_2", "face_3", "platter", "tonearm", "door", "window", "head", "tail"):
            if part_key(o.name) == w:
                seen.setdefault(w, []).append(o.name)
    for w, names in seen.items():
        if len(names) > 1:
            notes.append(f"部件名「{w}」有 {len(names)} 个（{'、'.join(names)}），网页只用第一个")

    # 尺寸
    spec = SPEC[name]
    if meshes and spec[1] is not None:
        lo, hi = local_bbox(root, objs, depsgraph)
        have = hi - lo
        want = (spec[1], spec[3], spec[2])  # X 宽、Y 深、Z 高
        ratios = [w / h for w, h in zip(want, have) if w > 0.01 and h > 1e-6]
        fit = min(ratios) if ratios else 1.0
        size_txt = f"{have.x:.3f} × {have.z:.3f} × {have.y:.3f}（宽×高×深），规格 {spec[1]} × {spec[2]} × {spec[3]}"
        if abs(fit - 1) > SIZE_TOLERANCE:
            notes.append(f"尺寸 {size_txt}：网页会整体缩放到 {fit:.2f} 倍")
        else:
            notes.append(f"尺寸 {size_txt}：网页缩放 {fit:.2f} 倍，正常")
        if abs(lo.z) > 0.01:
            notes.append(f"底面不在原点高度（最低点 z = {lo.z:.3f}），网页会自动贴到桌面/地面")
        cx, cy = (lo.x + hi.x) / 2, (lo.y + hi.y) / 2
        if abs(cx) > 0.03 or abs(cy) > 0.03:
            notes.append(f"外框中心偏离原点 ({cx:.3f}, {cy:.3f})，网页会自动居中")
    return problems, notes


# ---------------------------------------------------------------- 导出

def export(root, objs, path):
    view_layer = bpy.context.view_layer
    saved_matrix = root.matrix_basis.copy()
    saved_sel = [o for o in bpy.context.scene.objects if o.select_get()]
    saved_active = view_layer.objects.active
    try:
        root.matrix_basis = Matrix.Identity(4)  # 资产规格：底面中心在原点、正面朝 −Y
        bpy.context.view_layer.update()
        for o in saved_sel:
            o.select_set(False)
        for o in objs:
            o.select_set(True)
        view_layer.objects.active = root
        bpy.ops.export_scene.gltf(
            filepath=path,
            export_format="GLB",
            use_selection=True,
            use_active_scene=True,  # 只导当前场景（不然别的场景里选中的东西也会混进来）
            export_apply=True,  # 应用修改器（只在导出的这份里，场景不变）
            export_yup=True,
            export_cameras=False,
            export_lights=False,
            export_animations=False,
            export_extras=False,
            export_texcoords=True,
            export_normals=True,
            export_materials="EXPORT",
            export_image_format="AUTO",
            **DRACO,
        )
    finally:
        root.matrix_basis = saved_matrix
        for o in objs:
            o.select_set(False)
        for o in saved_sel:
            o.select_set(True)
        view_layer.objects.active = saved_active
        bpy.context.view_layer.update()


def main():
    opts = parse_args()
    scene = bpy.context.scene
    out_dir = opts["out"] or os.path.join(project_dir(), "_inbox")
    roots = find_roots(scene)
    names = opts["only"] or sorted(roots, key=lambda n: list(SPEC).index(n))
    depsgraph = bpy.context.evaluated_depsgraph_get()

    print(f"== Shuo 导出：场景「{scene.name}」 → {out_dir}" + ("（只检查）" if opts["check"] else ""))
    exported, blocked = [], []
    for name in names:
        if name not in SPEC:
            print(f"\n✗ {name}：不认识这个名字（要和 SCENE_SPEC 第 4 节的中文名一样）")
            blocked.append(name)
            continue
        found = roots.get(name, [])
        if len(found) != 1:
            why = "当前场景里找不到它的根物体" if not found else f"有 {len(found)} 个同名根物体（{'、'.join(o.name for o in found)}），不知道导哪个"
            print(f"\n✗ {name}：{why}")
            blocked.append(name)
            continue
        root = found[0]
        objs = [root] + list(root.children_recursive)
        # 不在当前视图层里的物体选不中，也导不出
        missing = [o.name for o in objs if o.name not in bpy.context.view_layer.objects]
        problems, notes = check(name, root, objs, depsgraph)
        if missing:
            problems.append(f"这些物体所在的集合被排除了：{'、'.join(missing[:5])}")

        print(f"\n{'✗' if problems else '✓'} {name}（根「{root.name}」，{len(objs)} 个物体）")
        for p in problems:
            print(f"   问题：{p}")
        for n in notes:
            print(f"   提醒：{n}")
        if problems:
            print("   → 没有导出")
            blocked.append(name)
            continue
        if opts["check"]:
            continue
        os.makedirs(out_dir, exist_ok=True)
        path = os.path.join(out_dir, f"模型-{name}.glb")
        export(root, objs, path)
        mb = os.path.getsize(path) / 1024 / 1024
        warn = f"  ⚠ 超过 {MAX_MB:.0f} MB" if mb > MAX_MB else ""
        print(f"   → 已导出 {path}（{mb:.2f} MB）{warn}")
        exported.append(name)

    print(f"\n== 完成：导出 {len(exported)} 个，未通过 {len(blocked)} 个" + (f"（{'、'.join(blocked)}）" if blocked else ""))
    if exported:
        print("下一步：在项目里运行 npm run inbox，把它们压缩后放进网页。")
    return exported, blocked


if __name__ == "__main__":
    main()

"""Rebuild the JINZHAI gate with Blender 4.5 (bpy), numpy and a local calligraphy font.
Blender X right, Y into campus, Z up. glTF Z therefore points to the street.
The scale and occluded surfaces are estimates, not survey data.
"""

import bpy, os, math, random, json
import numpy as np
from pathlib import Path
from math import sin, cos, pi
from mathutils import Vector

root = Path(__file__).resolve().parents[1]
scenes = root / "Native/Content/Scenes"
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
random.seed(1958)
R = random.uniform
pick = random.choice
allbat = []


def group(name):
    c = bpy.data.collections.new(name)
    scene.collection.children.link(c)
    return c


def link(obj, c):
    c.objects.link(obj)
    return obj


def mat(name, rgb, rough=0.67, metal=0.02, glow=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bs = m.node_tree.nodes.get("Principled BSDF")
    col = [(int(rgb[k : k + 2], 16) / 255) ** 2.2 for k in [0, 2, 4]] + [1]
    m.diffuse_color = col
    bs.inputs["Base Color"].default_value = col
    bs.inputs["Roughness"].default_value = rough
    bs.inputs["Metallic"].default_value = metal
    if glow:
        bs.inputs["Emission Color"].default_value = col
        bs.inputs["Emission Strength"].default_value = glow
    return m


# Same batched geometry convention as the library. Each logical part is an editable mesh.
class Batch:
    def __init__(self, group, name):
        self.group = group
        self.name = name
        self.v = []
        self.f = []
        self.m = []
        self.materials = {}
        self.smooth = []
        allbat.append(self)

    def add(self, mat, vs, fs, smooth=False):
        s = len(self.v)
        self.v.extend(vs)
        k = self.materials.setdefault(mat, len(self.materials))
        if smooth:
            self.smooth.extend(range(len(self.f), len(self.f) + len(fs)))
        self.f.extend([tuple(s + i for i in f) for f in fs])
        self.m.extend([k] * len(fs))

    def build(self):
        if not self.f:
            return
        me = bpy.data.meshes.new(self.name)
        me.from_pydata(self.v, [], self.f)
        for mat in self.materials:
            me.materials.append(mat)
        me.polygons.foreach_set("material_index", np.asarray(self.m, dtype=np.int32))
        for index in self.smooth:
            me.polygons[index].use_smooth = True
        me.update()
        self.obj = link(bpy.data.objects.new(self.name, me), self.group)
        self.v = self.f = self.m = self.smooth = None
        return self.obj

    def box(self, m, x, y, z, w, d, h):
        a, b, c = x - w * 0.5, y - d * 0.5, z - h * 0.5
        u, v, t = a + w, b + d, c + h
        self.add(
            m,
            [(a, b, c), (u, b, c), (u, v, c), (a, v, c), (a, b, t), (u, b, t), (u, v, t), (a, v, t)],
            [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)],
        )

    def rod(self, m, a, b, r, r2=None, n=10):
        v = Vector(b) - Vector(a)
        if v.length < 0.0001:
            return
        z = v.normalized()
        x = z.orthogonal().normalized()
        y = z.cross(x)
        circ = [x * cos(2 * pi * i / n) + y * sin(2 * pi * i / n) for i in range(n)]
        if r2 is None:
            r2 = r
        vs = [tuple(Vector(a) + c * r) for c in circ] + [tuple(Vector(b) + c * r2) for c in circ]
        fs = [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)] + [
            tuple(reversed(range(n))),
            tuple(range(n, 2 * n)),
        ]
        self.add(m, vs, fs)

    def cyl(self, m, x, y, z, r, h, n=24):
        self.rod(m, (x, y, z - h / 2), (x, y, z + h / 2), r, n=n)

    def pane(self, m, a, b, c, d):
        self.add(m, [a, b, c, d], [(0, 1, 2, 3)])

    def oval(self, m, x, y, z, a, b, c, n=12, rings=7):
        vs = [(x, y, z - c), (x, y, z + c)]
        fs = []
        for j in range(1, rings):
            t = pi * j / rings
            for i in range(n):
                p = 2 * pi * i / n
                vs.append((x + a * cos(p) * sin(t), y + b * sin(p) * sin(t), z - c * cos(t)))
                q = 2 + n * (j - 1) + i
                u = 2 + n * (j - 1) + (i + 1) % n
                if j == 1:
                    fs.append((0, u, q))
                if j == rings - 1:
                    fs.append((1, q, u))
                else:
                    fs.append((q, u, u + n, q + n))
        self.add(m, vs, fs, True)


facade = group("01 石材门楼")
words = group("02 校名")
inside = group("03 玻璃窗与吊顶")
details = group("04 门前陈设")
garden = group("05 林荫道")
views = group("06 机位")
granite = [
    mat("花岗岩 " + str(i), h) for i, h in enumerate(["b6ada5", "b8afa7", "b4aaa2", "bcb1a9", "b9aea6"])
]
rust = [mat("红石 " + str(i), h, 0.35) for i, h in enumerate(["733335", "793937", "642a2d", "703134"])]
joint = mat("分缝", "5e5352")
foot = mat("基座", "92877d")
edge = mat("倒角", "d5ccc2")
gold = mat("烫金", "ffbd2a", 0.29, 0.67, 0.32)
steel = mat("不锈钢", "bcc2c3", 0.3, 0.59)
bronze = mat("铜框", "51392c", 0.33, 0.57)
black = mat("金属压条", "2b2926", 0.4, 0.4)
glass = [
    mat("镀膜玻璃 " + str(i), h, 0.15, 0.73)
    for i, h in enumerate(["b68b49", "906a39", "6d5235", "a5814e", "453c38"])
]
light = mat("灯芯", "ffdfa2", 0.26, 0.03, 2.6)
plaster = mat("吊顶", "e2dacf")
red = mat("朱红", "bc3025")
white = mat("反光漆", "f5eee5")
blue = mat("校蓝", "164979")
pine = mat("松绿", "1b604e")
stone = mat("石雕", "c4baab")
shade = mat("浮雕暗纹", "93887e")
dark = mat("阴刻", "605754")
# A 26-panel span. The upper six courses bridge the clear opening.
body = Batch(facade, "主体 | 花岗岩墩及梁")
unit = 0.93
W = 13 * unit
A = 8 * unit
D = 5.6
H = 10.2
for sign in [-1, 1]:
    x = sign * (A + W) / 2
    body.box(joint, x, D / 2, 3.3, W - A, D, 6.6)
    base = Batch(facade, "须弥座 " + str(sign))
    for i in range(11):
        for j in range(6):
            base.box(
                pick(granite),
                sign * (W + 0.032),
                D * (j + 0.5) / 6,
                0.3 + 0.6 * i,
                0.064,
                D / 6 - 0.013,
                0.587,
            )
    for j in range(6):
        for i in range(11, 17):
            body.box(
                pick(granite),
                sign * (W + 0.032),
                D * (j + 0.5) / 6,
                0.3 + 0.6 * i,
                0.064,
                D / 6 - 0.013,
                0.587,
            )
    for y in [-0.13, D + 0.13]:
        f = 1 if y < 0 else -1
        base.box(foot, x, y, 0.97, W - A + 0.16, 0.32, 1.94)
        base.box(granite[0], x, y, 1.98, W - A + 0.32, 0.49, 0.14)
        base.box(edge, x, y, 2.062, W - A + 0.30, 0.48, 0.028)
        for i in range(15):
            base.box(shade, x + (i - 7) * 0.303, y - f * 0.163, 0.54, 0.276, 0.056, 0.88)
            base.box(granite[2], x + (i - 7) * 0.303, y - f * 0.196, 0.56, 0.243, 0.035, 0.82)
        base.box(foot, x, y, 0.06, W - A + 0.23, 0.41, 0.12)
body.box(joint, 0, D / 2, 8.4, W * 2, D, 3.6)
for side in [-1, 1]:
    y = D / 2 + side * (D / 2 + 0.045)
    panels = Batch(facade, "外立面 | 校外" if side < 0 else "外立面 | 校内")
    for i in range(17):
        for j in range(-13, 13):
            if i < 11 and -8 <= j < 8:
                continue
            panels.box(
                pick(granite), (j + 0.5) * unit, y + side * 0.022, 0.3 + 0.6 * i, unit - 0.012, 0.063, 0.588
            )
    for i in range(16):
        panels.box(granite[0], (i - 7.5) * unit, y - side * 0.235, 6.586, unit - 0.013, 0.54, 0.04)
    for s in [-1, 1]:
        for i in range(11):
            panels.box(pick(granite), s * (A - 0.018), y - side * 0.235, 0.3 + 0.6 * i, 0.042, 0.54, 0.586)
    panels.box(foot, 0, y, 10.22, W * 2 + 0.14, 0.17, 0.094)
    panels.box(edge, 0, y, 10.267, W * 2 + 0.19, 0.20, 0.018)
body.box(foot, 0, D / 2, 10.21, W * 2, D, 0.035)
body.cyl(steel, 0, D / 2, 12.1, 0.032, 3.84)
body.cyl(black, 0, D / 2, 10.33, 0.12, 0.19)
for j in range(-12, 13):
    body.box(joint, j * 0.93, D / 2, 10.234, 0.022, D, 0.018)
for s in [-1, 1]:
    body.box(foot, s * W, D / 2, 10.225, 0.16, D, 0.1)

# Solid red portal returns, recessed glass on the two sides of the passage.
trim = Batch(inside, "枣红色内框")
for f in [-1, 1]:
    y = D / 2 + f * 2.18
    for i in range(16):
        trim.box(pick(rust), (i - 7.5) * unit, y, 6.22, 0.929, 0.37, 0.76)
    for s in [-1, 1]:
        for i in range(10):
            trim.box(pick(rust), s * 6.995, y, 0.292 + 0.584 * i, 0.893, 0.37, 0.582)
        trim.box(black, s * 6.561, y, 3.5, 0.035, 0.39, 4.7)
        trim.box(rust[1], s * 7.343, y + f * 0.124, 3.3, 0.17, 0.17, 6.53)
for s in [-1, 1]:
    g = Batch(inside, "铜框玻璃 " + str(s))
    g.box(rust[0], 7.02 * s, D / 2, 0.59, 1.03, 4.12, 1.18)
    g.box(black, 7.04 * s, D / 2, 3.48, 1, 4.09, 4.67)
    g.box(bronze, 6.48 * s, D / 2, 1.22, 0.14, 4.14, 0.08)
    for i in range(6):
        y = 0.78 + i * 0.808
        g.box(bronze, s * 6.476, y, 3.535, 0.115, 0.067, 4.614)
        g.box(steel, s * 6.418, y, 3.535, 0.008, 0.012, 4.614)
        if i == 5:
            continue
        for j, (a, b) in enumerate([(1.26, 2.35), (2.35, 3.45), (3.45, 4.62), (4.62, 5.8)]):
            g.box(
                glass[(3, 1, 0, 3, 2)[i] if j > 0 else 4],
                s * 6.51,
                y + 0.404,
                (a + b) / 2,
                0.05,
                0.795,
                b - a - 0.026,
            )
            g.box(bronze, s * 6.471, y + 0.404, a, 0.103, 0.81, 0.064)
        g.box(rust[i % 3], s * 6.49, y + 0.404, 0.59, 0.06, 0.799, 1.18)
ceil = Batch(inside, "天花 | 格栅筒灯")
ceil.box(joint, 0, 2.8, 6.23, 13.16, 4.22, 0.78)
for i in range(16):
    for j in range(5):
        x = (i - 7.5) * 0.82
        y = 2.8 + (j - 2) * 0.82
        ceil.box(plaster, x, y, 5.826, 0.813, 0.813, 0.03)
        if i % 2 and j in (1, 3):
            ceil.cyl(steel, x, y, 5.796, 0.114, 0.034)
            ceil.cyl(light, x, y, 5.776, 0.082, 0.01)
for x in (-3.15, 0, 3.15):
    for j in range(6):
        ceil.box(joint, x, 2.7 + j * 0.049, 5.803, 1.14, 0.029, 0.018)

# Convert the sign to standalone beveled meshes; the font is not needed at runtime.
font = bpy.data.fonts.load(os.getenv("GATE_FONT", r"C:\Windows\Fonts\STXINGKA.TTF"))


def lettering(name, text, x, y, z, size, spacing, material, depth):
    for i, ch in enumerate(text):
        curve = bpy.data.curves.new(name + ch, "FONT")
        curve.body = ch
        curve.font = font
        curve.align_x = "CENTER"
        curve.align_y = "CENTER"
        curve.extrude = depth
        curve.bevel_depth = 0.004 if size > 0.2 else 0.001
        curve.bevel_resolution = 2
        curve.resolution_u = 6
        obj = link(bpy.data.objects.new(name + ch, curve), words)
        curve.materials.append(material)
        obj.rotation_euler.x = pi / 2
        bpy.context.view_layer.update()
        mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        bpy.data.objects.remove(obj, do_unlink=True)
        pts = [v.co for v in mesh.vertices]
        scale = size / max(max(v[k] for v in pts) - min(v[k] for v in pts) for k in [0, 1])
        center = Vector([(max(v[k] for v in pts) + min(v[k] for v in pts)) / 2 for k in [0, 1]] + [0])
        for v in mesh.vertices:
            q = (v.co - center) * scale
            v.co = (q.x + x + (i - (len(text) - 1) / 2) * spacing, y - q.z, z + q.y)
        mesh.update()
        link(bpy.data.objects.new(name + ch, mesh), words)


lettering("铜字 · ", "中国科学技术大学", 0, -0.205, 8.41, 1.17, 2.02, gold, 0.048)
body.box(blue, 8.52, -0.148, 2.66, 1.06, 0.09, 0.66)
body.box(steel, 8.52, -0.154, 2.38, 0.92, 0.09, 0.025)
lettering("铭牌 · ", "金寨路", 8.52, -0.208, 2.69, 0.15, 0.212, white, 0.011)


# Paired carved lions. Local coordinates follow the plinth, facing the street.
for sign in [-1, 1]:
    lion = Batch(details, "石狮 " + str(sign))
    X = sign * 10.2
    Y = -3.05
    for z, w, d, h, m in [
        (0.10, 1.87, 2.23, 0.20, foot),
        (0.23, 1.78, 2.14, 0.07, stone),
        (0.5, 1.59, 1.94, 0.51, stone),
        (0.81, 1.76, 2.11, 0.11, shade),
        (0.92, 1.90, 2.23, 0.14, stone),
    ]:
        lion.box(m, X, Y, z, w, d, h)
    for i in range(-3, 4):
        lion.oval(shade, X + 0.206 * i, Y - 0.977, 0.51, 0.096, 0.032, 0.17, 8, 5)

    def ball(x, y, z, a, b, c, m=stone, n=12):
        lion.oval(m, X + x * sign, Y + y, z, a, b, c, n, max(6, n // 2))

    # Haunches, chest, legs and toes.
    ball(0, 0.23, 1.74, 0.56, 0.7, 0.79, n=20)
    ball(0, -0.09, 2.04, 0.54, 0.57, 0.76, n=20)
    for u in [-1, 1]:
        ball(0.39 * u, 0.32, 1.41, 0.32, 0.57, 0.455, n=16)
        ball(0.41 * u, 0.05, 1.1, 0.25, 0.41, 0.14)
        ball(0.33 * u, -0.37, 1.78, 0.19, 0.24, 0.48)
        h = 1.13 if u == 1 else 1.49
        ball(0.36 * u, -0.46, (h + 1.74) / 2, 0.152, 0.187, (1.96 - h) / 2)
        ball(0.36 * u, -0.59, h, 0.21, 0.267, 0.132)
        for i in [-1, 0, 1]:
            ball(0.36 * u + 0.112 * i, -0.78, h - 0.013, 0.072, 0.107, 0.089)
    ball(-0.36, -0.612, 1.2, 0.224, 0.224, 0.224, shade, 16)
    for i in range(10):
        p = pi * i / 5
        ball(-0.36 + 0.207 * cos(p), -0.612 + 0.207 * sin(p), 1.22, 0.032, 0.032, 0.035)
    # Mane rosettes, ears and curled eyebrows.
    ball(0, -0.25, 2.66, 0.58, 0.57, 0.55, n=22)
    for j in range(4):
        for i in range(14):
            p = pi * 2 * (i + 0.5 * (j % 2)) / 14
            if sin(p) < -0.56 and j < 3:
                continue
            r = [0.54, 0.604, 0.56, 0.41][j]
            x = r * cos(p)
            y = -0.19 + r * sin(p)
            z = 2.32 + 0.236 * j
            ball(x, y, z, 0.146, 0.146, 0.155, n=10)
            ball(x + 0.11 * cos(p), y + 0.11 * sin(p), z + 0.027, 0.068, 0.068, 0.074, shade, 8)
    ball(0, -0.21, 3.105, 0.35, 0.319, 0.134)
    for u in [-1, 1]:
        ball(0.518 * u, -0.397, 2.88, 0.166, 0.115, 0.217)
        ball(0.518 * u, -0.485, 2.88, 0.111, 0.05, 0.142, shade)
        ball(0.368 * u, -0.647, 2.55, 0.194, 0.155, 0.211)
        ball(0.224 * u, -0.739, 2.723, 0.158, 0.081, 0.137, shade)
        ball(0.224 * u, -0.808, 2.723, 0.109, 0.055, 0.11)
        ball(0.224 * u, -0.862, 2.723, 0.048, 0.02, 0.056, dark)
        for k in range(6):
            ball(u * (0.09 + k * 0.062), -0.758 + 0.02 * k, 2.81 + 0.075 * sin(0.65 * k), 0.073, 0.082, 0.071)
    ball(0, -0.75, 2.365, 0.338, 0.167, 0.132)
    ball(0, -0.864, 2.435, 0.302, 0.101, 0.092, dark)
    ball(0, -0.858, 2.391, 0.146, 0.121, 0.052, shade)
    for u in [-1, 1]:
        ball(0.134 * u, -0.828, 2.529, 0.213, 0.148, 0.113)
        ball(0.19 * u, -0.943, 2.467, 0.037, 0.036, 0.065)
    ball(0, -0.923, 2.613, 0.155, 0.105, 0.073, shade)
    for u in [-1, 1]:
        ball(0.085 * u, -1.014, 2.61, 0.038, 0.019, 0.021, dark)
    for i in range(15):
        p = pi * i / 14
        ball(0.546 * cos(p), -0.105 - 0.569 * sin(p), 2.28 - 0.139 * sin(p), 0.093, 0.084, 0.085, shade)
    ball(0, -0.698, 2.01, 0.12, 0.101, 0.139)
    ball(0, 0.884, 1.72, 0.21, 0.144, 0.42)

# Folded gate and small objects seen in the approach panorama.
barrier = Batch(details, "伸缩门 | 铰接杆与滚轮")
for i in range(13):
    x = -6.21 + 0.38 * i
    barrier.box(steel, x, 3.11, 0.77, 0.102, 0.32, 1.31)
    barrier.box(black, x, 3.11, 1.439, 0.137, 0.35, 0.066)
    barrier.box(white, x, 3.11, 1.416, 0.125, 0.352, 0.024)
    barrier.rod(black, (x, 2.9, 0.109), (x, 3.32, 0.109), 0.109, n=14)
    barrier.rod(steel, (x, 2.88, 0.109), (x, 3.33, 0.109), 0.056)
    if i == 12:
        continue
    for j in range(2):
        for flip in [-1, 1]:
            barrier.rod(
                steel,
                (x, 3.04 + 0.07 * flip, 0.18 + j * 0.554),
                (x + 0.38, 3.04 + 0.07 * flip, 0.734 + j * 0.554),
                0.023,
            )
            barrier.rod(
                steel,
                (x, 3.04 + 0.07 * flip, 0.734 + j * 0.554),
                (x + 0.38, 3.04 + 0.07 * flip, 0.18 + j * 0.554),
                0.024,
            )
barrier.box(steel, -1.49, 3.11, 0.79, 0.45, 0.55, 1.48)
barrier.box(black, -1.49, 2.818, 1.14, 0.371, 0.051, 0.49)
barrier.box(red, -1.49, 2.78, 1.18, 0.271, 0.025, 0.034)
barrier.box(black, -1.49, 3.11, 0.16, 0.47, 0.6, 0.18)
stand = Batch(details, "遮阳伞 | 值班桌")
stand.box(rust[2], 8.32, -3.26, 0.40, 1.98, 0.64, 0.80)
stand.box(bronze, 8.32, -3.26, 0.828, 2.06, 0.71, 0.062)
stand.cyl(steel, 8.32, -3.04, 1.28, 0.023, 2.56)
stand.rod(pine, (8.32, -3.04, 2.18), (8.32, -3.04, 2.58), 1.62, 0.22, 12)
stand.rod(pine, (8.32, -3.04, 2.56), (8.32, -3.04, 2.67), 0.42, 0.036, 12)
for i in range(12):
    a = i * pi / 6
    x, y = 8.32 + 1.619 * cos(a), -3.04 + 1.619 * sin(a)
    stand.rod(edge, (8.32, -3.04, 2.598), (x, y, 2.18), 0.008)
    u, v = 8.32 + 1.619 * cos(a + pi / 6), -3.04 + 1.619 * sin(a + pi / 6)
    stand.pane(pine, (x, y, 2.04), (u, v, 2.04), (u, v, 2.18), (x, y, 2.18))
    stand.rod(white, (x, y, 2.056), (u, v, 2.056), 0.012)
for x, y in [(-8.36, -4.46), (9.22, -4.67), (6.1, -1.6)]:
    stand.box(black, x, y, 0.026, 0.42, 0.42, 0.05)
    stand.rod(red, (x, y, 0.05), (x, y, 0.75), 0.175, 0.035, 16)
    stand.rod(white, (x, y, 0.44), (x, y, 0.55), 0.101, 0.078, 16)
for j in range(9):
    stand.box(red if j % 2 else white, 4.9 + 0.162 * j, 1.8, 0.189, 0.162, 0.43, 0.378)
stand.box(steel, 5.95, -0.54, 1.01, 0.667, 0.12, 1.78)
stand.box(red, 5.95, -0.611, 1.72, 0.64, 0.037, 0.124)
stand.box(blue, 5.95, -0.611, 1.42, 0.64, 0.037, 0.431)
stand.box(steel, 5.95, -0.54, 0.06, 0.74, 0.51, 0.12)

# Street and campus axis. Paths follow the collision rectangles exported below.
pave = Batch(garden, "金寨路与校内林荫道")
grass = mat("草坪", "708045")
road = mat("沥青", "535355", 0.88)
line = mat("道路黄", "e5ac3f")
brick = mat("步道", "ad9585")
pave.box(grass, 0, 8, -0.17, 89, 82, 0.25)
pave.box(road, 0, -7, -0.064, 25, 20, 0.128)
pave.box(road, 0, 22, -0.067, 14, 42, 0.13)
pave.box(road, 0, -24, -0.07, 89, 16, 0.136)
pave.box(road, 0, 25, -0.08, 84, 8, 0.15)
for s in [-1, 1]:
    pave.box(line, s * 0.117, -8, 0.006, 0.105, 16, 0.01)
    pave.box(line, 0, -24 + s * 0.105, 0.003, 89, 0.11, 0.008)
    pave.box(brick, 25 * s, -11.42, -0.042, 25, 9, 0.18)
    pave.box(foot, 25 * s, -15.97, 0.045, 25, 0.14, 0.125)
    pave.box(brick, 8.3 * s, 20, 0.009, 2.6, 40, 0.08)
    for i in range(11):
        pave.box(white, (i - 5) * 8, -24 + s * 4.0, 0.008, 3.9, 0.153, 0.007)
    for i in range(14):
        pave.box(joint, s * 25, -15.62 + i * 0.62, 0.05, 25, 0.014, 0.006)
    for i in range(27):
        pave.box(joint, s * (12.89 + i * 0.93), -11.44, 0.05, 0.014, 8.96, 0.006)
    for i in range(38):
        if 20 <= i <= 28:
            continue
        pave.box(foot, 7.055 * s, i + 0.5, 0.062, 0.151, 0.987, 0.125)
    for i in range(10):
        x = s * (12.94 + 2.36 * i)
        pave.cyl(black, x, -15.38, 0.31, 0.115, 0.53)
        for z in [0.27, 0.461]:
            pave.cyl(line, x, -15.38, z, 0.118, 0.073)
    for i in range(7):
        x = 8.15 + 0.642 * i
        pave.rod(line, (x * s, -5.3, 0.015), ((x - 2.3) * s, -8.12, 0.015), 0.054, n=6)
    for y in [-5.3, -8.12]:
        pave.box(line, s * (10.075 if y > -6 else 7.775), y, 0.014, 3.99, 0.11, 0.024)
    for x in [8.15, 12.0]:
        pave.rod(line, (s * x, -5.3, 0.015), (s * (x - 2.3), -8.12, 0.015), 0.053, n=6)
    fence = Batch(garden, "校园围栏 " + str(s))
    fence.box(foot, 25 * s, 1, 0.31, 26, 0.42, 0.62)
    fence.box(edge, 25 * s, 1, 0.628, 26, 0.54, 0.06)
    for j in range(10):
        x = s * (12.4 + j * 2.78)
        fence.box(granite[1], x, 1, 1.19, 0.42, 0.53, 2.38)
        fence.box(foot, x, 1, 2.412, 0.55, 0.64, 0.097)
        if j == 9:
            break
        for z in [0.79, 1.94, 2.044]:
            fence.box(black, x + s * 1.39, 1, z, 2.78, 0.054, 0.051)
        for k in range(14):
            u = x + s * (0.278 + 0.17 * k)
            fence.cyl(black, u, 1, 1.382, 0.019, 1.44, 6)
            fence.rod(black, (u, 1, 2.1), (u, 1, 2.23), 0.038, 0.003, 6)
    for y in (10, 19, 31, 40):
        x = s * 9.95
        pave.rod(black, (x, y, 0), (x, y, 5.34), 0.091, 0.051)
        pave.cyl(black, x, y, 0.452, 0.137, 0.91)
        pave.cyl(black, x, y, 5.27, 0.246, 0.103)
        pave.oval(light, x, y, 5.50, 0.234, 0.234, 0.249)
        pave.rod(black, (x, y, 5.68), (x, y, 5.83), 0.287, 0.027)


# A few recessed masses beyond the rows of trees anchor the distant sight lines.
back = Batch(garden, "远景 | 校园建筑轮廓")
wall = mat("粉墙", "d7bf9c")
sash = mat("远景窗", "46565d", 0.3, 0.42)
for s in [-1, 1]:
    x = s * 23.5
    for y in [14, 38]:
        back.box(wall, x, y, 5.8, 12, 11, 11.6)
        back.box(foot, x, y, 11.62, 12.6, 11.6, 0.284)
        for k in range(3):
            z = 2.12 + k * 3.58
            for j in range(6):
                back.box(sash, x - 5.01 + 2 * j, y - 5.516, z, 1.35, 0.064, 1.96)
                back.box(sash, x - s * 6.01, y - 4.55 + 1.825 * j, z, 0.064, 1.25, 1.96)
            back.box(granite[3], x, y, z - 1.04, 12.21, 11.21, 0.14)

hedge = Batch(garden, "绿篱")
greens = [mat("绿篱 " + str(i), code) for i, code in enumerate(["475e24", "6b772a", "55692a", "2d4c29"])]
for s in [-1, 1]:
    for i in range(51):
        hedge.oval(
            pick(greens),
            s * (12.8 + i * 0.51),
            -0.23 + R(-0.42, 0.42),
            0.66,
            R(0.6, 1.03),
            0.94,
            R(0.62, 1.04),
            8,
            5,
        )
    for y in range(6, 40):
        if 20 < y < 30:
            continue
        hedge.oval(pick(greens), s * 11.47, y, 0.34, 0.8, 1.24, R(0.51, 0.87), 8, 4)
    for i in range(32):
        hedge.oval(pick(greens), s * R(8, 41), R(-32, -30), 0.49, 1.86, 1.08, R(0.92, 1.48), 8, 5)

# Low, layered horizon beyond the playable area. No imported panorama textures.
pave.box(grass, 0, 8, -0.364, 154, 140, 0.25)
pave.box(road, 0, 54, -0.106, 14, 26, 0.164)
pave.box(road, 0, -39, -0.117, 148, 14, 0.18)
pave.box(foot, 0, -37, 6.42, 140, 8, 1.28)
pave.box(shade, 0, -37, 5.66, 140, 5, 0.48)
pave.box(edge, 0, -33, 7.02, 139, 0.22, 0.33)
for k in range(-4, 5):
    x = k * 17 + 8
    pave.box(foot, x, -37, 2.79, 1.63, 2.92, 5.64)
    pave.box(granite[2], x, -37, 5.11, 2.58, 4.42, 0.66)
for z in [7.4, 7.58]:
    pave.box(steel, 0, -33.2, z, 140, 0.06, 0.061)
for i in range(88):
    pave.box(steel, i * 1.6 - 70, -33.2, 7.3, 0.061, 0.06, 0.61)
far = [mat("远景 " + str(i), h) for i, h in enumerate(["89939d", "939e9f", "b6afa0", "9d978d"])]
for s in [-1, 1]:
    for k in range(-4, 5):
        x = k * 15.4
        y = (57 if s < 0 else 71) * s + R(-3, 3)
        floors = random.randint(4, 10) if s < 0 else random.randint(3, 5)
        h = 3.24 * floors
        back.box(pick(far), x, y, h / 2, 14.1, 9.2, h)
        back.box(foot, x + 1, y, h + 0.62, 6.2, 4, 1.3)
        for i in range(floors):
            back.box(sash, x, y - s * 4.61, 2 + 3.24 * i, 13.45, 0.07, 1.48)
        for i in range(7):
            back.box(foot, x + 2 * i - 6, y - s * 4.67, h / 2, 0.32, 0.11, h)
    for j in range(36):
        x = s * (0.48 + j * 1.7)
        hedge.oval(pick(greens), x, 62 + R(-2, 2), 1.05, 1.83, 2.3, R(1.5, 3.42), 9, 5)
        hedge.oval(pick(greens), x, -47 + R(-2, 2), 1, 2.66, 2.1, R(1.24, 2.8), 9, 5)
    for i in range(180):
        x = s * R(5, 12.3)
        y = R(-15, 18)
        a = R(0, pi)
        u, v = 0.076 * cos(a), 0.076 * sin(a)
        hedge.pane(
            pick(greens),
            (x + u, y + v, 0.063),
            (x - 0.6 * v, y + 0.6 * u, 0.066),
            (x - u, y - v, 0.062),
            (x + 0.6 * v, y - 0.6 * u, 0.065),
        )

for batch in allbat:
    batch.build()

# Link mesh data once per species. Each visible tree remains a separate glTF node.
with bpy.data.libraries.load(str(root / "art/library.blend")) as (source, dest):
    dest.meshes = sorted(n for n in source.meshes if n.startswith("乔木"))[3:]
# Duplicate the three local data blocks to drop Blender's weak asset-library paths.
species = [mesh.copy() for mesh in dest.meshes]
trees = []


def plant(x, y, scale):
    obj = link(bpy.data.objects.new("乔木 %03d" % len(trees), pick(species)), garden)
    obj.location = (x, y, 0)
    obj.rotation_euler.z = R(0, 2 * pi)
    obj.scale = (scale,) * 3
    trees.append([round(x, 2), round(-y, 2), round(scale * 8.6, 2)])


for s in [-1, 1]:
    for k in range(10):
        plant(s * (2 + k * 4.8), R(51, 60), R(1.24, 1.93))
        plant(s * (1 + k * 4.8), R(-50, -44), R(1.27, 2.12))
    for k in range(6):
        plant(s * R(7.5, 10), R(31, 49), R(1.20, 1.59))
    for y in [6.9, 13, 17.8, 30.5, 36.5, 42.5]:
        plant(s * 10.76, y, R(1.21, 1.65))
    for y in [4, 10, 17, 22, 28, 36, 44]:
        plant(s * R(13.7, 16.7), y, R(1.12, 1.78))
    for x in [16, 22, 28, 34, 40]:
        plant(s * x, -5.1, R(0.95, 1.42))
        plant(s * x, 3.5, R(1.03, 1.47))
    for x in [8, 14, 20, 26, 32, 38]:
        plant(s * x, -31.55, R(1.02, 1.38))
    for x in [4, 10, 16, 22, 28, 34, 40]:
        plant(s * x, 46.6, R(1.18, 1.59))
    for y in [-11, 0, 8, 15, 22, 29, 36, 43]:
        plant(s * R(34, 40), y, R(1.11, 1.64))
bark = mat("树皮", "69503d")
for me in species:
    for j, m in enumerate(me.materials):
        if "秋叶" in m.name:
            me.materials[j] = pick(greens)
        else:
            me.materials[j] = bark

# Camera angles are vertical, independent of Blender's sensor fit.
focus = []


def camera(name, p, t, fov):
    cam = bpy.data.cameras.new(name)
    cam.sensor_fit = "VERTICAL"
    cam.lens = cam.sensor_height / (2 * math.tan(math.radians(fov) / 2))
    obj = link(bpy.data.objects.new(name, cam), views)
    obj.location = p
    delta = Vector(t) - Vector(p)
    obj.rotation_euler = delta.to_track_quat("-Z", "Y").to_euler()
    focus.append(round(delta.length, 5))
    return obj


scene.render.resolution_x = 1600
scene.render.resolution_y = 1000
scene.camera = camera("01 正面全景", (0, -22, 2.24), (0, 1.7, 3.78), 46)
camera("02 建筑鸟瞰", (23, -30, 25), (0, 3, 3.48), 42)
camera("03 题字近景", (3.48, -12.8, 4.72), (0.59, 0, 8.22), 46)
camera("04 校内回望", (-3.44, 29, 2.47), (0, 3, 4.35), 45)
scene.world = bpy.data.worlds.new("晴天")
scene.world.color = (0.45, 0.56, 0.72)
sun = bpy.data.lights.new("日光", "SUN")
sun.energy = 3
obj = link(bpy.data.objects.new("日光", sun), views)
obj.rotation_euler = Vector((46, 34, -68)).to_track_quat("-Z", "Y").to_euler()
scene.render.engine = "CYCLES"
bpy.context.view_layer.update()
bpy.data.orphans_purge(do_recursive=True)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(root / "art/jinzhai.blend"), compress=True)
bpy.ops.export_scene.gltf(
    filepath=str(scenes / "jinzhai.glb"),
    export_format="GLB",
    export_lights=False,
    export_cameras=True,
    export_texcoords=False,
    export_animations=False,
    export_yup=True,
)
walls = [
    [-3.78, -3.11, 5.33, 0.61],
    [8.32, 3.26, 2.06, 0.75],
    [5.95, 0.54, 0.74, 0.51],
    [5.55, -1.8, 1.53, 0.47],
]
for s in [-1, 1]:
    walls.extend(
        [
            [s * 9.31, -2.8, 5.72, 5.77],
            [s * 10.2, 3.05, 1.9, 2.24],
            [s * 25, -1, 26, 0.6],
            [s * 23.5, -14, 12, 11],
            [s * 23.5, -38, 12, 11],
        ]
    )
gate = dict(
    id="jinzhai",
    name="金寨路大门",
    spawn=[0, 22],
    bounds=[30, -32, 27],
    walls=walls,
    lakes=[],
    trees=trees,
    focus=focus,
    stops=[
        [
            "金寨路大门",
            "gate",
            0,
            7,
            0,
            "抬头看门楣上的八个金字，再从枣红色门框下穿过。沿着林荫道往里走，回头就能看到校门的另一面。",
        ]
    ],
)
tour = scenes / "tour.json"
data = json.loads(tour.read_text(encoding="utf8"))
tour.write_text(
    json.dumps([c for c in data if c["id"] != "jinzhai"] + [gate], ensure_ascii=False, indent=2) + "\n",
    encoding="utf8",
)

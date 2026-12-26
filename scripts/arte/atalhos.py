# Render: uv pip install --python 3.12 --target scripts/arte/libs scikit-image; depois reduzir para 240 px em public/icons/atalho-<peça>.webp
# Ilustrações 3D dos atalhos do Vitraa: blender -b -P art.py -- <peças> <tamanho> <amostras> <pasta>
import sys, os, math
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "libs"))
import numpy as np
from skimage.measure import marching_cubes
from scipy.ndimage import gaussian_filter, map_coordinates
import bpy
from mathutils import Vector
A = sys.argv[sys.argv.index("--") + 1:]
NAMES, SIZE, SPP, OUT = A[0].split(","), int(A[1]), int(A[2]), A[3]
RED, DEEP, CREAM, GOLD, AMBER, WHITE, PINK, INK = "#EB2F1C", "#B3170C", "#FFF1DC", "#FFC021", "#FF9A1F", "#FFFFFF", "#FF7A6B", "#5A1A12"

def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c) + (1,)
MATS = {}
def mat(h, rough=.34, coat=.35):
    k = (h, rough, coat)
    if k not in MATS:
        m = bpy.data.materials.new(h); m.use_nodes = True
        b = m.node_tree.nodes["Principled BSDF"]; i = b.inputs
        i["Base Color"].default_value = lin(h); i["Roughness"].default_value = rough
        i["Coat Weight"].default_value = coat; i["Coat Roughness"].default_value = .18
        i["Subsurface Weight"].default_value = .06; i["Subsurface Radius"].default_value = (.12, .05, .03)
        MATS[k] = m
    return MATS[k]

def fillet(pts, r, n=10):
    out = []; L = len(pts)
    for i, p in enumerate(pts):
        p = Vector(p[:2]); rr = pts[i][2] if len(pts[i]) > 2 else r
        a, b = Vector(pts[i - 1][:2]) - p, Vector(pts[(i + 1) % L][:2]) - p
        ang = a.angle(b)
        if rr <= 0 or ang > math.pi - .02: out.append(tuple(p)); continue
        d = min(rr / math.tan(ang / 2), a.length * .48, b.length * .48)
        s, e = p + a.normalized() * d, p + b.normalized() * d
        for k in range(n + 1):
            t = k / n; q = s * (1 - t) ** 2 + p * 2 * t * (1 - t) + e * t * t; out.append(tuple(q))
    return out
def plate(pts, depth, color, bevel=.05, at=(0, 0, 0), rot=(0, 0, 0), parent=None, holes=(), squash=1, **m):
    """contorno 2D (x, z) virado para a câmera, com espessura e borda macia: volume por campo de distância, sem riscos nas pontas"""
    P = [np.array(r, float) for r in (pts, *holes)]; lo, hi = P[0].min(0), P[0].max(0)
    depth /= squash; bevel = min(bevel, depth / 2 - .001); h = max(max(hi - lo) / 150, .006); pad = (4 if squash == 1 else 18) * h
    X, Z = np.meshgrid(np.arange(lo[0] - pad, hi[0] + pad, h), np.arange(lo[1] - pad, hi[1] + pad, h), indexing="ij")
    d2 = np.full(X.shape, 1e9); ins = np.zeros(X.shape, bool)
    for ring in P:
        a, b = ring, np.roll(ring, -1, 0)
        for (ax, az), (bx, bz) in zip(a, b):
            ex, ez = bx - ax, bz - az; L = ex * ex + ez * ez
            if L < 1e-12: continue
            t = np.clip(((X - ax) * ex + (Z - az) * ez) / L, 0, 1); d2 = np.minimum(d2, (X - ax - t * ex) ** 2 + (Z - az - t * ez) ** 2)
            if (az > 0) != (bz > 0) or az != bz: ins ^= ((az > Z) != (bz > Z)) & (X < (bx - ax) * (Z - az) / ((bz - az) or 1e-12) + ax)
    d = np.sqrt(d2) * np.where(ins, -1, 1); d = gaussian_filter(d, 1.6 if squash == 1 else 5)
    Y = np.arange(-depth / 2 - pad, depth / 2 + pad, h); wy = np.abs(Y) - (depth / 2 - bevel); wx = d + bevel
    F = np.minimum(np.maximum(wx[:, None, :], wy[None, :, None]), 0) + np.hypot(np.maximum(wx, 0)[:, None, :], np.maximum(wy, 0)[None, :, None]) - bevel
    F = gaussian_filter(F, .8); v, f, _, _ = marching_cubes(F, 0, spacing=(h, h, h))
    # normal pelo gradiente do volume: brilho contínuo, sem degrau da malha
    N = np.stack([map_coordinates(gaussian_filter(G, 1), (v / h).T, order=1, mode="nearest") for G in np.gradient(F)], 1)
    v += (lo[0] - pad, Y[0], lo[1] - pad); v[:, 1] *= squash; N[:, 1] /= squash; N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12
    me = bpy.data.meshes.new("p"); me.from_pydata(v.tolist(), [], f.tolist()); me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); me.use_auto_smooth = True; me.normals_split_custom_set_from_vertices(N.tolist())
    o = bpy.data.objects.new("p", me); bpy.context.collection.objects.link(o); me.materials.append(mat(color, **m))
    e = empty(at, rot, parent); o.parent = e
    return e
def empty(at=(0, 0, 0), rot=(0, 0, 0), parent=None):
    e = bpy.data.objects.new("e", None); bpy.context.collection.objects.link(e)
    e.location = at; e.rotation_euler = [math.radians(x) for x in rot]; e.parent = parent; return e
def box(size, color, at, bevel=.06, parent=None, taper=1, rot=(0, 0, 0), **m):
    bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.object
    for v in o.data.vertices:
        k = taper if v.co.z < 0 else 1
        v.co = (v.co.x * size[0] * k, v.co.y * size[1] * k, v.co.z * size[2])
    b = o.modifiers.new("b", "BEVEL"); b.width = bevel; b.segments = 8; b.limit_method = "NONE"
    for f in o.data.polygons: f.use_smooth = True
    o.data.use_auto_smooth = True; o.modifiers.new("w", "WEIGHTED_NORMAL")
    o.location = at; o.rotation_euler = [math.radians(x) for x in rot]; o.parent = parent; o.data.materials.append(mat(color, **m)); return o
def tube(pts, r, color, parent=None, **m):
    c = bpy.data.curves.new("t", "CURVE"); c.dimensions = "3D"; c.bevel_depth = r; c.bevel_resolution = 8; c.use_fill_caps = True
    s = c.splines.new("POLY"); s.points.add(len(pts) - 1)
    for q, p in zip(s.points, pts): q.co = (*p, 1)
    s.use_smooth = True
    o = bpy.data.objects.new("t", c); bpy.context.collection.objects.link(o); o.parent = parent; o.data.materials.append(mat(color, **m)); return o
rect = lambda w, h: [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)]
circle = lambda r, n=72, cx=0, cy=0: [(cx + r * math.cos(2 * math.pi * k / n), cy + r * math.sin(2 * math.pi * k / n)) for k in range(n)]
def star(R, k=.56, r=.12):
    return fillet([((R if i % 2 == 0 else R * k) * math.sin(i * math.pi / 5), (R if i % 2 == 0 else R * k) * math.cos(i * math.pi / 5), r if i % 2 == 0 else r * .5) for i in range(10)], r)
def heart(s):
    P = []
    for k in range(120):
        t = 2 * math.pi * k / 120
        P.append((s * 16 * math.sin(t) ** 3 / 16, s * (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - .8 * math.cos(4 * t)) / 16))
    # ponta de baixo macia
    i = min(range(120), key=lambda j: P[j][1]); lo = P[(i - 7) % 120]; hi = P[(i + 7) % 120]; tip = P[i]
    for d in range(-7, 8):
        u = (d + 7) / 14; P[(i + d) % 120] = tuple(lo[a] * (1 - u) ** 2 + (tip[a]) * 2 * u * (1 - u) + hi[a] * u * u for a in (0, 1))
    return P

def selos():
    g = empty(rot=(8, -13, -22))
    plate(fillet(rect(2.5, 2.0), .36), .36, RED, .15, parent=g)
    for i in range(5):
        x, z = (i % 3 - 1) * .74, (.43 if i < 3 else -.43)
        plate(circle(.32), .14, CREAM, .06, (x, -.21, z), parent=g); plate(star(.22, r=.06), .1, RED, .045, (x, -.3, z), parent=g)
    s = empty((.84, -.8, -.6), (6, 12, 14))
    plate(star(1.04, k=.58, r=.32), .62, GOLD, .42, parent=s, squash=.6, rough=.24, coat=.7)
def arrow(R, w, a0, a1, head):
    n = 40; f = lambda r, a: (r * math.cos(math.radians(a)), r * math.sin(math.radians(a)))
    A = [a0 + (a1 - a0) * k / n for k in range(n + 1)]; tip = a1 + math.copysign(head, a1 - a0)
    p = [f(R + w / 2, a) for a in A] + [(*f(R + w * 1.22, a1), .07), (*f(R, tip), .06), (*f(R - w * 1.22, a1), .07)] + [f(R - w / 2, a) for a in reversed(A)]
    q = fillet([(*x, 0) if len(x) == 2 else x for x in p], 0); return q
def repetir():
    g = empty(rot=(10, 7, 24))
    box((1.95, 1.0, 1.95), AMBER, (0, 0, -.1), .1, g, taper=.86)
    box((1.72, .78, .1), INK, (0, 0, .85), .03, g, rough=.8, coat=0)
    for y, c in ((.4, "#E9800F"), (-.52, RED)):
        tube([(-.48 * math.cos(t * math.pi / 32) , y, .62 + (.12 if t in (0, 32) else 0) * 0 + .72 * math.sin(t * math.pi / 32) ** .8) for t in range(33)], .085, c, g)
    s = empty((.62, -1.1, -.55), (4, 6, 10))
    plate(circle(.86), .3, RED, .12, parent=s)
    for a in (20, 200): plate(arrow(.45, .19, a + 118, a, 38), .14, WHITE, .05, (0, -.2, 0), parent=s)
def favoritas():
    g = empty(rot=(9, 0, 24))
    box((2.1, 1.15, 1.6), CREAM, (0, 0, -.35), .1, g)
    box((2.3, 1.3, .16), "#F3D9B4", (0, 0, -1.12), .06, g)
    plate(fillet([(-.27, -.5, 0), (.27, -.5, 0), (.27, .5), (-.27, .5)], .22), .1, "#FF9A1F", .03, (-.58, -.6, -.52), parent=g)
    plate(fillet(rect(.86, .62), .12), .1, "#7CCBFF", .03, (.4, -.6, -.36), parent=g, rough=.12, coat=1)
    box((2.36, 1.25, .2), RED, (0, .02, .98), .08, g)
    w = 2.36 / 5
    for i in range(5):
        pts = [(-w / 2, .42), (-w / 2, -.3)] + [(w / 2 * math.cos(math.radians(a)), -.3 + w / 2 * math.sin(math.radians(a))) for a in range(190, 351, 10)] + [(w / 2, -.3), (w / 2, .42)]
        plate(pts, .16, RED if i % 2 == 0 else WHITE, .06, ((i - 2) * w, -.8, .62), (-38, 0, 0), g)
    s = empty((.8, -1.3, -.55), (4, 10, 12)); plate(heart(.84), .66, RED, .52, parent=s, squash=.6, rough=.22, coat=.8)
def cupons():
    g = empty(rot=(8, -28, -22)); W, H, n = 1.36, .92, .28
    side = lambda x, s: [(x + n * math.cos(math.radians(a)), s * H + n * math.sin(math.radians(a))) for a in (range(180, 361, 12) if s > 0 else range(180, -1, -12))]
    x = .42
    pts = fillet([(-W, -H, .22)] + [(*p, 0) for p in side(x, -1)] + [(W, -H, .22), (W, H, .22)] + [(*p, 0) for p in reversed(side(x, 1))] + [(-W, H, .22)], 0)
    plate(pts, .4, RED, .16, parent=g)
    for k in range(3): plate(fillet(rect(.09, .2), .04), .08, "#FFC9B8", .03, (x, -.2, (k - 1) * .33), parent=g)
    for a, b in ((-.92, .33), (-.18, -.33)): plate(circle(.23), .16, GOLD, .06, (a, -.24, b), parent=g, holes=(circle(.095),))
    plate(fillet(rect(.17, 1.12), .08), .16, GOLD, .06, (-.55, -.24, 0), (0, 54, 0), g)
    plate(star(.27, r=.07), .16, WHITE, .06, (.92, -.24, 0), parent=g)

def scene():
    bpy.ops.wm.read_factory_settings(use_empty=True); MATS.clear(); sc = bpy.context.scene
    sc.render.engine = "CYCLES"; sc.cycles.samples = SPP; sc.cycles.use_denoising = False; sc.cycles.max_bounces = 6
    sc.render.film_transparent = True; sc.render.resolution_x = sc.render.resolution_y = SIZE; sc.view_settings.view_transform = "Standard"
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (1, .97, .95, 1); w.node_tree.nodes["Background"].inputs[1].default_value = .42
    def area(at, size, power, color=(1, 1, 1)):
        l = bpy.data.lights.new("l", "AREA"); l.size = size; l.energy = power; l.color = color; o = bpy.data.objects.new("l", l); sc.collection.objects.link(o)
        o.location = at; o.rotation_euler = (-Vector(at)).to_track_quat("-Z", "Y").to_euler()
    area((-3.5, -5, 6), 3.2, 600); area((5, -4.5, 1), 4, 130, (1, .9, .82)); area((2.5, 4, 5), 3, 380)
    cam = bpy.data.cameras.new("c"); cam.lens = 85; co = bpy.data.objects.new("c", cam); sc.collection.objects.link(co); sc.camera = co
    d = Vector((0, -math.cos(math.radians(14)), math.sin(math.radians(14)))); co.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler(); co.location = d * 10
    return sc, co
def frame(sc, cam):
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); pts = []
    for o in sc.objects:
        if o.type in ("MESH", "CURVE"):
            e = o.evaluated_get(dg); m = e.to_mesh(); pts += [o.matrix_world @ v.co for v in m.vertices]; e.to_mesh_clear()
    for _ in range(6):
        inv = cam.matrix_world.inverted(); q = [(p.x / -p.z, p.y / -p.z) for p in (inv @ v for v in pts)]
        xs, ys = [a for a, _ in q], [b for _, b in q]; cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2; half = max(max(xs) - min(xs), max(ys) - min(ys)) / 2
        D = 10; cam.location += cam.matrix_world.to_3x3() @ Vector((cx * D, cy * D, 0)); cam.data.angle = 2 * math.atan(half * 1.03); bpy.context.view_layer.update()
for n in NAMES:
    sc, cam = scene(); globals()[n](); frame(sc, cam); sc.render.filepath = f"{OUT}/{n}.png"; bpy.ops.render.render(write_still=True)

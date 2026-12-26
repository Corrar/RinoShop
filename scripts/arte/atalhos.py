# Ilustrações 3D dos atalhos do Vitraa (Blender como módulo do Python).
# cd scripts/arte && uv venv --python 3.13 .venv && uv pip install --python .venv/bin/python bpy==5.3.1 scikit-image scipy
# .venv/bin/python atalhos.py <peças separadas por vírgula> <tamanho> <amostras> <pasta>; depois reduzir para 264 px em public/icons
import sys, math
import numpy as np
from skimage.measure import marching_cubes
from scipy.ndimage import gaussian_filter, map_coordinates, distance_transform_edt
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import spsolve
import bpy
from mathutils import Vector

NAMES, SIZE, SPP, OUT = sys.argv[1].split(","), int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
Q = 1 if SIZE >= 600 else .6  # finura da malha
# cada cor tem luz (alto) e sombra (baixo): dá volume sem parecer chapado
RED, CREAM, GOLD, AMBER, WHITE = ("#FF3F22", "#DB1A0C"), ("#FFF7E8", "#FFE0B8"), ("#FFE14A", "#FFB400"), ("#FFBC45", "#FF9218"), ("#FFFFFF", "#FFFAF6")
DEEP, INSIDE, GLASS, PEACH, SAND = ("#D3200F", "#B4150A"), ("#A84E08", "#8A3D05"), ("#BDEBFF", "#5DBDF5"), ("#FFB9A3", "#FF9C84"), ("#FFDFAE", "#FFC788")

def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c) + (1,)
MATS = {}
def mat(pair, rough=.32, coat=.45):
    k = (pair, rough, coat)
    if k in MATS: return MATS[k]
    m = bpy.data.materials.new("m"); m.use_nodes = True; T = m.node_tree; b = T.nodes["Principled BSDF"]
    tc, sep, ramp = T.nodes.new("ShaderNodeTexCoord"), T.nodes.new("ShaderNodeSeparateXYZ"), T.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "EASE"; e = ramp.color_ramp.elements; e[0].position, e[1].position = .05, .95; e[0].color, e[1].color = lin(pair[1]), lin(pair[0])
    T.links.new(tc.outputs["Generated"], sep.inputs[0]); T.links.new(sep.outputs["Z"], ramp.inputs[0]); T.links.new(ramp.outputs[0], b.inputs["Base Color"])
    for n, v in (("Roughness", rough), ("Coat Weight", coat), ("Coat Roughness", .2), ("Subsurface Weight", .12), ("Subsurface Scale", .12)): b.inputs[n].default_value = v
    b.inputs["Subsurface Radius"].default_value = (1, .45, .3); MATS[k] = m; return m

def empty(at=(0, 0, 0), rot=(0, 0, 0), parent=None):
    e = bpy.data.objects.new("e", None); bpy.context.collection.objects.link(e)
    e.location = at; e.rotation_euler = [math.radians(x) for x in rot]; e.parent = parent; return e
def solid(f, lo, hi, color, at=(0, 0, 0), rot=(0, 0, 0), parent=None, n=230, blur=.9, **m):
    """superfície f(x, y, z) = 0; a normal sai do próprio volume, então o brilho corre liso"""
    lo, hi = np.array(lo, float), np.array(hi, float); h = max(hi - lo) / (n * Q); lo -= 4.37 * h; hi += 4.6 * h  # fração: face plana nunca cai exata na grade
    X, Y, Z = np.meshgrid(*[np.arange(a, b, h) for a, b in zip(lo, hi)], indexing="ij")
    F = gaussian_filter(f(X, Y, Z).astype(np.float32), blur); v, t, _, _ = marching_cubes(F, 0)
    N = np.stack([map_coordinates(gaussian_filter(G, 1.2), v.T, order=1, mode="nearest") for G in np.gradient(F)], 1); N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12
    me = bpy.data.meshes.new("p"); me.from_pydata((v * h + lo).tolist(), [], t.tolist()); me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); me.normals_split_custom_set_from_vertices(N.tolist())
    o = bpy.data.objects.new("p", me); bpy.context.collection.objects.link(o); me.materials.append(mat(color, **m)); e = empty(at, rot, parent); o.parent = e; return e

# ---- formas 2D (distância com sinal)
def rrect(w, h, r): return lambda x, z: np.hypot(np.maximum(np.abs(x) - w / 2 + r, 0), np.maximum(np.abs(z) - h / 2 + r, 0)) + np.minimum(np.maximum(np.abs(x) - w / 2 + r, np.abs(z) - h / 2 + r), 0) - r
def disc(r): return lambda x, z: np.hypot(x, z) - r
def ring(r, w): return lambda x, z: np.abs(np.hypot(x, z) - r) - w / 2
def move(f, dx, dz, a=0):
    c, s = math.cos(math.radians(a)), math.sin(math.radians(a)); return lambda x, z: f((x - dx) * c + (z - dz) * s, -(x - dx) * s + (z - dz) * c)
def poly(pts, r=0):
    P = np.array(pts, float)
    def f(x, z):
        d = np.full(x.shape, 1e9); ins = np.zeros(x.shape, bool)
        for (ax, az), (bx, bz) in zip(P, np.roll(P, -1, 0)):
            ex, ez = bx - ax, bz - az; t = np.clip(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez), 0, 1); d = np.minimum(d, np.hypot(x - ax - t * ex, z - az - t * ez))
            if az != bz: ins ^= ((az > z) != (bz > z)) & (x < ex * (z - az) / ez + ax)
        return np.where(ins, -d, d) - r
    return f
def star2(R, k=.56, r=.12): return poly([((R - r) * (1 if i % 2 == 0 else k) * math.sin(i * math.pi / 5), (R - r) * (1 if i % 2 == 0 else k) * math.cos(i * math.pi / 5)) for i in range(10)], r)
smin = lambda a, b, k: np.minimum(a, b) - np.maximum(k - np.abs(a - b), 0) ** 2 / (4 * k)
def soft(d, wy, b, p=2.4):
    """borda macia de curvatura contínua (sem a linha onde a parte plana começa)"""
    u, v = d + b, wy + b; return np.where((u > 0) & (v > 0), (np.maximum(u, 0) ** p + np.maximum(v, 0) ** p) ** (1 / p), np.maximum(u, v)) - b
def plate(shape, w, h, depth, color, bevel=.05, at=(0, 0, 0), rot=(0, 0, 0), parent=None, **m):
    b = min(bevel, depth / 2 - .002); return solid(lambda x, y, z: soft(shape(x, z), np.abs(y) - depth / 2, b), (-w / 2, -depth / 2, -h / 2), (w / 2, depth / 2, h / 2), color, at, rot, parent, **m)
def puff(shape, w, h, depth, color, at=(0, 0, 0), rot=(0, 0, 0), parent=None, **m):
    """forma inflada como balão: altura = raiz da solução de Poisson dentro do contorno"""
    n = 200; H = max(w, h) * 1.12 / n; g = (np.arange(n) - n / 2) * H; X, Z = np.meshgrid(g, g, indexing="ij"); d = gaussian_filter(shape(X, Z), 2); I = d < 0; idx = -np.ones(I.shape, int); idx[I] = np.arange(I.sum()); r, c, v = [idx[I]], [idx[I]], [np.full(I.sum(), 4.)]
    for ax, s in ((0, 1), (0, -1), (1, 1), (1, -1)):
        J = np.roll(idx, s, ax); ok = I & (J >= 0); r.append(idx[ok]); c.append(J[ok]); v.append(np.full(ok.sum(), -1.))
    u = np.zeros(I.shape); u[I] = spsolve(coo_matrix((np.concatenate(v), (np.concatenate(r), np.concatenate(c)))).tocsr(), np.ones(I.sum())); top = u.max(); u /= top
    u = np.where(I, u, -np.maximum(d, 0) * 2.2 / max(w, h) * 2); u = gaussian_filter(u, 1.5)
    f = lambda x, y, z: (y / (depth / 2)) ** 2 - map_coordinates(u, [x / H + n / 2, z / H + n / 2], order=1, mode="nearest")
    return solid(f, (-w / 2, -depth / 2, -h / 2), (w / 2, depth / 2, h / 2), color, at, rot, parent, **m)
def tube(pts, r, color, parent=None, **m):
    c = bpy.data.curves.new("t", "CURVE"); c.dimensions = "3D"; c.bevel_depth = r; c.bevel_resolution = 12; c.use_fill_caps = True
    s = c.splines.new("NURBS"); s.points.add(len(pts) - 1); s.use_endpoint_u = True; s.order_u = 4; s.resolution_u = 8
    for q, p in zip(s.points, pts): q.co = (*p, 1)
    s.use_smooth = True; o = bpy.data.objects.new("t", c); bpy.context.collection.objects.link(o); o.parent = parent; c.materials.append(mat(color, **m)); return o

GLOSS = dict(rough=.27, coat=.8)
def selos():
    g = empty(rot=(7, -12, -24)); card = rrect(2.56, 2.06, .4)
    plate(card, 2.56, 2.06, .4, RED, .17, parent=g)
    plate(lambda x, z: np.abs(card(x, z) + .17) - .02, 2.3, 1.8, .05, PEACH, .02, (0, -.2, 0), parent=g, n=300)
    for i in range(5):
        x, z = (i % 3 - 1) * .7, (.4 if i < 3 else -.4)
        plate(disc(.3), .6, .6, .16, CREAM, .07, (x, -.23, z), parent=g, n=110); puff(star2(.215, .55, .035), .44, .44, .15, RED, (x, -.3, z), parent=g, n=110)
    s = empty((.82, -.86, -.6), (4, 12, 10)); puff(star2(1.06, .6, .2), 2.12, 2.12, 1.02, GOLD, parent=s, **GLOSS)
def repetir():
    g = empty(rot=(9, 6, 27)); W, D, H = 1.9, 1.02, 2.0
    def bag(x, y, z):
        k = 1 + .07 * z / H; gus = .055 * np.exp(-(y / .16) ** 2) * np.clip((z + H / 2) / H, 0, 1)  # dobra lateral do papel
        box = lambda w, d, r: np.hypot(np.maximum(np.abs(x / k) + gus - w / 2 + r, 0), np.maximum(np.abs(y / k) - d / 2 + r, 0)) + np.minimum(np.maximum(np.abs(x / k) + gus - w / 2 + r, np.abs(y / k) - d / 2 + r), 0) - r
        hem = .035 / (1 + np.exp(-(z - H / 2 + .34) / .012))  # barra dobrada na boca
        out = soft(box(W, D, .13) - hem, np.abs(z) - H / 2, .1); inn = np.maximum(box(W - .16, D - .16, .08), -(z - H / 2 + 1.1)); return np.maximum(out, -inn)
    solid(bag, (-W / 2 - .1, -D / 2 - .1, -H / 2), (W / 2 + .1, D / 2 + .1, H / 2), AMBER, parent=g, blur=1.1, rough=.42, coat=.25)
    plate(rrect(1.7, .8, .06), 1.7, .8, .06, INSIDE, .02, (0, 0, .55), (90, 0, 0), g, rough=.8, coat=0)
    for y in (D / 2 + .06, -D / 2 - .1):
        a = [(-.46, y, .52), (-.46, y, .8), (-.45, y, 1.15), (-.4, y, 1.5), (-.2, y, 1.74), (0, y, 1.77)]; tube(a + [(-p[0], p[1], p[2]) for p in a[-2::-1]], .078, RED, g)
        for x in (-.46, .46): plate(disc(.15), .3, .3, .1, CREAM if y < 0 else AMBER, .045, (x, y + (.03 if y < 0 else 0), .54), parent=g, n=70)
    s = empty((.66, -1.16, -.6), (3, 6, 8)); plate(disc(.9), 1.8, 1.8, .38, RED, .16, parent=s, **GLOSS); plate(ring(.77, .035), 1.6, 1.6, .05, PEACH, .02, (0, -.185, 0), parent=s)
    def arr(x, z):
        x = -x  # sentido horário: repetir, não desfazer
        R, w = .43, .17; a = np.arctan2(z, x); half = math.radians(50); arc = np.where(np.abs(a) < half, np.abs(np.hypot(x, z) - R) - w / 2, np.minimum(np.hypot(x - R * math.cos(half), z - R * math.sin(half)), np.hypot(x - R * math.cos(half), z + R * math.sin(half))) - w / 2)
        tx, tz = R * math.cos(half), R * math.sin(half); c, q = math.cos(half + math.pi / 2 + .12), math.sin(half + math.pi / 2 + .12)
        P = [(tx + c * f + q * o, tz + q * f - c * o) for f, o in ((-.05, .2), (.27, 0), (-.05, -.2))]; return smin(arc, poly(P, .045)(x, z), .03)
    for a in (75, 255): plate(move(arr, 0, 0, a), 1.4, 1.4, .17, WHITE, .07, (0, -.23, 0), parent=s, n=260)
def favoritas():
    g = empty(rot=(8, 0, 26)); W, D, H = 2.1, 1.3, 1.75
    rbox = lambda w, d, h, b: (lambda x, y, z: soft(rrect(w, d, .12)(x, y), np.abs(z) - h / 2, b))
    solid(rbox(W, D, H, .08), (-W / 2, -D / 2, -H / 2), (W / 2, D / 2, H / 2), CREAM, (0, 0, -.32), parent=g)
    solid(rbox(W + .24, D + .24, .2, .07), (-1.2, -.8, -.1), (1.2, .8, .1), SAND, (0, 0, -1.2), parent=g)
    F = -D / 2; arch = lambda w, h: (lambda x, z: np.where(z > h / 2 - w / 2, np.hypot(x, z - h / 2 + w / 2) - w / 2, np.maximum(np.abs(x) - w / 2, -z - h / 2)))
    plate(arch(.74, 1.12), .74, 1.12, .12, WHITE, .045, (-.55, F, -.55), parent=g, n=120); plate(arch(.54, .98), .54, .98, .12, AMBER, .045, (-.55, F - .05, -.6), parent=g, n=120); puff(disc(.06), .12, .12, .12, GOLD, (-.39, F - .13, -.62), parent=g, n=50, **GLOSS)
    plate(rrect(.92, .8, .12), .92, .8, .12, WHITE, .045, (.45, F, -.35), parent=g, n=120); plate(rrect(.72, .6, .07), .72, .6, .1, GLASS, .04, (.45, F - .04, -.35), parent=g, n=120, rough=.08, coat=1)
    # toldo: tecido que curva para a frente e cai em ondas
    R, n5 = .62, 2.5 / 5; y0, z0 = F + .02, .28
    def stripe(cx):
        def f(x, y, z):
            Y, Z = -(y - y0), z - z0; a = np.arctan2(Y, Z); up = Z >= 0
            s = np.where(Y < 0, Y, np.where(up, R * a, R * math.pi / 2 - Z)); t = np.where((Y < 0) & up, Z - R, np.where(up, np.hypot(Y, Z) - R, Y - R)); end = R * math.pi / 2 + .02; X = x - cx
            d = np.where(s > end, np.hypot(X, s - end) - n5 / 2, np.maximum(np.abs(X) - n5 / 2, -s - .55)); return soft(d + .004, np.abs(t) - .085, .075)
        return f
    for i in range(5): c = (i - 2) * n5; solid(stripe(c), (c - n5 / 2, y0 - R - .1, z0 - .32), (c + n5 / 2, y0 + .56, z0 + R + .1), RED if i % 2 == 0 else WHITE, parent=g, n=150)
    solid(rbox(2.3, .85, .34, .1), (-1.15, -.45, -.17), (1.15, .45, .17), DEEP, (0, .3, .82), parent=g)
    s = empty((.95, -1.5, -.72), (0, 8, 6))
    solid(lambda x, y, z: np.cbrt((x * x + 2.25 * y * y + z * z - 1) ** 3 - x * x * z ** 3 - .1125 * y * y * z ** 3), (-1.2, -.75, -1.05), (1.2, .75, 1.3), RED, parent=empty(parent=s), blur=2.2, **GLOSS); s.scale = (.7,) * 3
def cupons():
    g = empty(rot=(7, -26, -24)); W, H, cut = 2.8, 1.9, .5
    tick = lambda x, z: np.maximum(np.maximum(rrect(W, H, .24)(x, z), .27 - np.hypot(x - cut, z - H / 2)), .27 - np.hypot(x - cut, z + H / 2))
    plate(lambda x, z: np.maximum(tick(x, z), x - cut + .02), W, H, .42, RED, .15, parent=g); plate(lambda x, z: np.maximum(tick(x, z), cut + .02 - x), W, H, .42, CREAM, .15, parent=g)
    p = empty((-.5, -.25, 0), (0, 26, 0), g)
    for a, b in ((-.36, .3), (.36, -.3)): plate(ring(.19, .135), .52, .52, .2, GOLD, .065, (a, 0, b), parent=p, n=110, **GLOSS)
    plate(move(rrect(.15, 1.1, .075), 0, 0, -30), .8, 1.2, .2, GOLD, .07, parent=p, n=160, **GLOSS); puff(star2(.32, .56, .06), .66, .66, .26, RED, (.95, -.22, 0), (0, 26, 0), g, n=130, **GLOSS)

def scene():
    bpy.ops.wm.read_factory_settings(use_empty=True); MATS.clear(); sc = bpy.context.scene; sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = SPP; sc.cycles.max_bounces = 8
    sc.cycles.use_denoising = True; sc.cycles.denoiser = "OPENIMAGEDENOISE"; sc.render.threads_mode = "FIXED"; sc.render.threads = 4
    sc.render.film_transparent = True; sc.render.resolution_x = sc.render.resolution_y = SIZE; sc.view_settings.view_transform = "Khronos PBR Neutral"
    # estúdio: céu claro em cima, rebatida quente embaixo; painéis redondos para o reflexo sair macio
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; T = w.node_tree; bg = T.nodes["Background"]; tc, sep, ramp = T.nodes.new("ShaderNodeTexCoord"), T.nodes.new("ShaderNodeSeparateXYZ"), T.nodes.new("ShaderNodeValToRGB")
    mr = T.nodes.new("ShaderNodeMapRange"); mr.inputs[1].default_value = -1; T.links.new(tc.outputs["Generated"], sep.inputs[0]); T.links.new(sep.outputs[2], mr.inputs[0]); T.links.new(mr.outputs[0], ramp.inputs[0]); T.links.new(ramp.outputs[0], bg.inputs[0])
    e = ramp.color_ramp.elements; e[0].color = (1, .82, .7, 1); e[1].color = (1, 1, 1, 1); m = e.new(.5); m.color = (.6, .57, .55, 1); bg.inputs[1].default_value = .7
    def area(at, size, power, color=(1, 1, 1)):
        l = bpy.data.lights.new("l", "AREA"); l.shape = "DISK"; l.size = size; l.energy = power; l.color = color; o = bpy.data.objects.new("l", l); sc.collection.objects.link(o); o.location = at; o.rotation_euler = (-Vector(at)).to_track_quat("-Z", "Y").to_euler()
    area((-3.4, -5.2, 6.2), 4.2, 530); area((6, -3, 1), 3, 90, (1, .88, .8)); area((3.5, 4.5, 4.5), 3.5, 420)
    cam = bpy.data.cameras.new("c"); co = bpy.data.objects.new("c", cam); sc.collection.objects.link(co); sc.camera = co
    d = Vector((0, -math.cos(math.radians(14)), math.sin(math.radians(14)))); co.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler(); co.location = d * 11; return sc, co
def frame(sc, cam):
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); P = []
    for o in sc.objects:
        if o.type in ("MESH", "CURVE"):
            e = o.evaluated_get(dg); m = e.to_mesh(); a = np.empty(len(m.vertices) * 3, np.float32); m.vertices.foreach_get("co", a); M = np.array(o.matrix_world); P.append(a.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]); e.to_mesh_clear()
    P = np.concatenate(P)
    for _ in range(6):
        M = np.array(cam.matrix_world.inverted()); q = P @ M[:3, :3].T + M[:3, 3]; s = q[:, :2] / -q[:, 2:]; a, b = s.min(0), s.max(0); c = (a + b) / 2
        cam.location += cam.matrix_world.to_3x3() @ Vector((c[0] * 11, c[1] * 11, 0)); cam.data.angle = 2 * math.atan(max(b - a) / 2 * 1.03); bpy.context.view_layer.update()
for n in NAMES: sc, cam = scene(); globals()[n](); frame(sc, cam); sc.render.filepath = f"{OUT}/{n}.png"; bpy.ops.render.render(write_still=True)

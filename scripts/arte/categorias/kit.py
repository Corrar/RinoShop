"""Estúdio das figuras 3D das categorias (Blender como módulo do Python).
Medidas livres (a câmera enquadra sozinha). Frente = -Y, direita = +X, cima = +Z.
Uso: .venv/bin/python render.py <slug> [tamanho=300] [amostras=48]"""
import math, os, random
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates
from skimage.measure import marching_cubes
import bpy, bmesh
from mathutils import Vector, Matrix, noise

R = math.radians
def lin(h):
    if not isinstance(h, str): return tuple(h) + (1,) * (4 - len(h))
    c = [int(h.lstrip("#")[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c) + (1,)

# ------------------------------------------------------------------ materiais
def mat(cor, rough=.45, coat=0., coat_rough=.1, sss=0., sss_cor=(1, .35, .2), sss_esc=.08, metal=0., trans=0., ior=1.45, sheen=0.,
        cor2=None, mancha=3., contraste=.5, degrade=None, bump=0., bump_esc=20., emit=0., spec=.5, aniso=0.):
    """cor2+mancha: variação orgânica entre duas cores (ruído). degrade=(baixo, alto): cor pela altura do próprio objeto (mistura com cor2 por ruído se houver).
    bump: relevo fino da superfície (0.05 pele lisa, 0.4 massa/tecido). sss: luz atravessando (pão .15, fruta .3, creme .2)."""
    m = bpy.data.materials.new("m"); m.use_nodes = True; T = m.node_tree; N, L = T.nodes, T.links; b = N["Principled BSDF"]
    co = N.new("ShaderNodeTexCoord")
    if degrade:
        s = N.new("ShaderNodeSeparateXYZ"); r = N.new("ShaderNodeValToRGB"); r.color_ramp.interpolation = "EASE"; e = r.color_ramp.elements
        e[0].color, e[1].color = lin(degrade[0]), lin(degrade[1]); L.new(co.outputs["Generated"], s.inputs[0]); L.new(s.outputs["Z"], r.inputs[0]); base = r.outputs[0]
    else:
        r = N.new("ShaderNodeRGB"); r.outputs[0].default_value = lin(cor); base = r.outputs[0]
    if cor2:
        n = N.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = mancha; n.inputs["Detail"].default_value = 5; L.new(co.outputs["Object"], n.inputs["Vector"])
        q = N.new("ShaderNodeValToRGB"); q.color_ramp.elements[0].position = .5 - contraste / 2; q.color_ramp.elements[1].position = .5 + contraste / 2 + .001; L.new(n.outputs["Fac"], q.inputs[0])
        x = N.new("ShaderNodeMix"); x.data_type = "RGBA"; L.new(q.outputs[0], x.inputs[0]); L.new(base, x.inputs[6]); x.inputs[7].default_value = lin(cor2); base = x.outputs[2]
    L.new(base, b.inputs["Base Color"])
    for k, v in (("Roughness", rough), ("Coat Weight", coat), ("Coat Roughness", coat_rough), ("Subsurface Weight", sss), ("Subsurface Scale", sss_esc), ("Metallic", metal), ("Transmission Weight", trans), ("IOR", ior), ("Sheen Weight", sheen), ("Specular IOR Level", spec), ("Anisotropic", aniso)): b.inputs[k].default_value = v
    b.inputs["Subsurface Radius"].default_value = sss_cor
    if emit: L.new(base, b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value = emit
    if bump:
        n = N.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = bump_esc; n.inputs["Detail"].default_value = 6; L.new(co.outputs["Object"], n.inputs["Vector"])
        p = N.new("ShaderNodeBump"); p.inputs["Strength"].default_value = bump; p.inputs["Distance"].default_value = .05; L.new(n.outputs["Fac"], p.inputs["Height"]); L.new(p.outputs[0], b.inputs["Normal"])
    return m
def mat_img(img, rough=.5, coat=0., **k):
    """imagem PIL ou caminho aplicada pela UV do objeto (use em plano(), rotulo() ou caixa com uv)"""
    if not isinstance(img, str): p = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out", f"tex_{id(img)}_{random.getrandbits(32)}.png"); img.save(p); img = p
    m = mat("#ffffff", rough, coat, **k); T = m.node_tree; t = T.nodes.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(img); t.extension = "EXTEND"
    T.links.new(t.outputs["Color"], T.nodes["Principled BSDF"].inputs["Base Color"]); T.links.new(t.outputs["Alpha"], T.nodes["Principled BSDF"].inputs["Alpha"]); return m

# -------------------------------------------------------------------- objetos
def vazio(at=(0, 0, 0), rot=(0, 0, 0), pai=None, esc=1.):
    e = bpy.data.objects.new("e", None); bpy.context.collection.objects.link(e); return poe(e, at, rot, pai, esc)
def poe(o, at=(0, 0, 0), rot=(0, 0, 0), pai=None, esc=1.):
    o.location = at; o.rotation_euler = [R(x) for x in rot]; o.scale = (esc,) * 3 if isinstance(esc, (int, float)) else esc; o.parent = pai; return o
def malha(vs, fs, material, at=(0, 0, 0), rot=(0, 0, 0), pai=None, esc=1., angulo=40, sub=0, chanfro=0., seg=4):
    """malha livre; chanfro arredonda as quinas, sub suaviza (subdivisão), angulo = até onde a quina parece lisa"""
    me = bpy.data.meshes.new("p"); me.from_pydata([tuple(map(float, v)) for v in vs], [], [tuple(f) for f in fs]); me.validate()
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new("p", me); bpy.context.collection.objects.link(o); me.materials.append(material); return liso(poe(o, at, rot, pai, esc), angulo, sub, chanfro, seg)
def liso(o, angulo=40, sub=0, chanfro=0., seg=4):
    if chanfro: b = o.modifiers.new("b", "BEVEL"); b.width = chanfro; b.segments = seg; b.limit_method = "ANGLE"; b.angle_limit = R(30); b.harden_normals = False
    if sub: s = o.modifiers.new("s", "SUBSURF"); s.levels = s.render_levels = sub
    o.data.polygons.foreach_set("use_smooth", [True] * len(o.data.polygons)); o.data.set_sharp_from_angle(angle=R(180 if sub or chanfro else angulo)); return o
def relevo(o, forca=.05, escala=1., detalhe=3, seed=0, sub=2):
    """deforma a malha com ruído (carne, pão, massa): forma irregular de verdade, não só brilho"""
    if sub: s = o.modifiers.new("s", "SUBSURF"); s.levels = s.render_levels = sub
    t = bpy.data.textures.new("n", "CLOUDS"); t.noise_scale = escala; t.noise_depth = detalhe
    d = o.modifiers.new("d", "DISPLACE"); d.texture = t; d.strength = forca; d.mid_level = .5; d.texture_coords = "OBJECT"; e = vazio((seed * 7.3, seed * 3.1, seed)); d.texture_coords_object = e; return o
def torno(perfil, material, n=96, at=(0, 0, 0), rot=(0, 0, 0), pai=None, esc=1., sub=1, angulo=40, fn=None):
    """peça de revolução: perfil [(raio, z), ...] de baixo para cima (raio 0 fecha). fn(ang, r, z) -> (r, z) permite ondular"""
    vs, fs, ids = [], [], []
    for r, z in perfil:
        if r <= 1e-6: ids.append([len(vs)] * n); vs.append((0, 0, z)); continue
        l = []
        for i in range(n): a = 2 * math.pi * i / n; q, w = fn(a, r, z) if fn else (r, z); l.append(len(vs)); vs.append((q * math.cos(a), q * math.sin(a), w))
        ids.append(l)
    for a, b in zip(ids, ids[1:]):
        for i in range(n):
            j = (i + 1) % n; f = []
            for k in (a[i], a[j], b[j], b[i]):
                if k not in f: f.append(k)
            if len(f) > 2: fs.append(f)
    return malha(vs, fs, material, at, rot, pai, esc, angulo, sub)
def caixa(w, d, h, material, raio=.06, at=(0, 0, 0), rot=(0, 0, 0), pai=None, seg=5):
    x, y, z = w / 2, d / 2, h / 2; v = [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z), (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
    return malha(v, [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], material, at, rot, pai, chanfro=min(raio, x * .98, y * .98, z * .98), seg=seg)
def esfera(r, material, at=(0, 0, 0), rot=(0, 0, 0), pai=None, esc=1., n=48):
    return torno([(r * math.sin(math.pi * i / (n // 2)), -r * math.cos(math.pi * i / (n // 2))) for i in range(n // 2 + 1)], material, n, at, rot, pai, esc, sub=0, angulo=180)
def tubo(pts, r, material, at=(0, 0, 0), rot=(0, 0, 0), pai=None, raios=None, fecha=False, grau=4, esc=1.):
    """tubo por uma curva suave; raios = multiplicador por ponto (afina as pontas)"""
    c = bpy.data.curves.new("t", "CURVE"); c.dimensions = "3D"; c.bevel_depth = r; c.bevel_resolution = 10; c.use_fill_caps = True; c.resolution_u = 14
    s = c.splines.new("NURBS"); s.points.add(len(pts) - 1); s.use_endpoint_u = not fecha; s.use_cyclic_u = fecha; s.order_u = min(grau, len(pts)); s.resolution_u = 14
    for i, (q, p) in enumerate(zip(s.points, pts)): q.co = (*p, 1); q.radius = raios[i] if raios else 1
    s.use_smooth = True; o = bpy.data.objects.new("t", c); bpy.context.collection.objects.link(o); c.materials.append(material); return poe(o, at, rot, pai, esc)
def chapa(contorno, esp, material, raio=.03, at=(0, 0, 0), rot=(0, 0, 0), pai=None, furos=(), seg=4):
    """recorte 2D (x, z) com espessura em y e borda arredondada; furos = lista de contornos"""
    c = bpy.data.curves.new("c", "CURVE"); c.dimensions = "2D"; c.fill_mode = "BOTH"; c.extrude = max(esp / 2 - raio, 1e-4); c.bevel_depth = raio; c.bevel_resolution = seg; c.offset = -raio
    for pts in (contorno, *furos):
        s = c.splines.new("POLY"); s.points.add(len(pts) - 1); s.use_cyclic_u = True
        for q, p in zip(s.points, pts): q.co = (p[0], p[1], 0, 1)
    tmp = bpy.data.objects.new("c", c); bpy.context.collection.objects.link(tmp); me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(tmp)
    me.transform(Matrix.Rotation(R(90), 4, "X")); me.materials.clear(); me.materials.append(material); o = bpy.data.objects.new("c", me); bpy.context.collection.objects.link(o); return liso(poe(o, at, rot, pai), 35)
def plano(w, h, material, at=(0, 0, 0), rot=(0, 0, 0), pai=None):
    """retângulo em pé virado para a frente (-Y) com UV inteira: para rótulo/tela com mat_img"""
    o = malha([(-w / 2, 0, -h / 2), (w / 2, 0, -h / 2), (w / 2, 0, h / 2), (-w / 2, 0, h / 2)], [(0, 1, 2, 3)], material, at, rot, pai); u = o.data.uv_layers.new(); 
    for l in o.data.loops: v = o.data.vertices[l.vertex_index].co; u.data[l.index].uv = (v.x / w + .5, v.z / h + .5)
    return o
def superficie(f, nu, nv, material, esp=0., at=(0, 0, 0), rot=(0, 0, 0), pai=None, sub=1, uv=False):
    """folha paramétrica f(u, v) -> (x, y, z), u e v de 0 a 1: alface, tecido, fita, queijo caído. esp dá espessura"""
    vs = [f(i / nu, j / nv) for i in range(nu + 1) for j in range(nv + 1)]; k = nv + 1
    o = malha(vs, [(i * k + j, (i + 1) * k + j, (i + 1) * k + j + 1, i * k + j + 1) for i in range(nu) for j in range(nv)], material, at, rot, pai, angulo=180)
    if uv:
        u = o.data.uv_layers.new()
        for l in o.data.loops: i, j = divmod(l.vertex_index, k); u.data[l.index].uv = (i / nu, j / nv)
    if esp: s = o.modifiers.new("e", "SOLIDIFY"); s.thickness = esp; s.offset = 0
    if sub: s = o.modifiers.new("s", "SUBSURF"); s.levels = s.render_levels = sub
    return o
def sdf(f, lo, hi, material, n=160, blur=.8, at=(0, 0, 0), rot=(0, 0, 0), pai=None, esc=1.):
    """superfície f(X, Y, Z) = 0 (negativo = dentro), em numpy: para formas que se fundem"""
    lo, hi = np.array(lo, float), np.array(hi, float); h = max(hi - lo) / n; lo -= 4.37 * h; hi += 4.6 * h
    X, Y, Z = np.meshgrid(*[np.arange(a, b, h) for a, b in zip(lo, hi)], indexing="ij"); F = gaussian_filter(f(X, Y, Z).astype(np.float32), blur); v, t, _, _ = marching_cubes(F, 0)
    G = np.stack([map_coordinates(gaussian_filter(g, 1.2), v.T, order=1, mode="nearest") for g in np.gradient(F)], 1); G /= np.linalg.norm(G, axis=1, keepdims=True) + 1e-12
    me = bpy.data.meshes.new("s"); me.from_pydata((v * h + lo).tolist(), [], t.tolist()); me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); me.normals_split_custom_set_from_vertices(G.tolist())
    o = bpy.data.objects.new("s", me); bpy.context.collection.objects.link(o); me.materials.append(material); return poe(o, at, rot, pai, esc)
def smin(a, b, k): return np.minimum(a, b) - np.maximum(k - np.abs(a - b), 0) ** 2 / (4 * k)
def copia(o, at, rot=(0, 0, 0), pai=None, esc=1.):
    """mesma malha em outro lugar (leve): grãos, gergelim, uvas. rot em graus ou Matrix/Quaternion"""
    c = o.copy(); bpy.context.collection.objects.link(c)
    if isinstance(rot, tuple): return poe(c, at, rot, pai, esc)
    poe(c, at, (0, 0, 0), pai, esc); c.rotation_euler = rot.to_euler(); return c
def alinha(normal, giro=0.): return Vector(normal).to_track_quat("Z", "Y") @ Matrix.Rotation(giro, 3, "Z").to_quaternion()

# -------------------------------------------------------------------- estúdio
def cena(tam=300, amostras=48, fios=2):
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.render.engine = "CYCLES"; c = sc.cycles; c.device = "CPU"; c.samples = amostras; c.max_bounces = 8; c.transparent_max_bounces = 12
    c.use_denoising = True; c.denoiser = "OPENIMAGEDENOISE"; c.sample_clamp_indirect = 6; sc.render.threads_mode = "FIXED"; sc.render.threads = fios
    sc.render.film_transparent = True; sc.render.resolution_x = sc.render.resolution_y = tam; sc.view_settings.view_transform = "Khronos PBR Neutral"; sc.view_settings.exposure = .12
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; T = w.node_tree; bg = T.nodes["Background"]; tc, sp, rp, mr = (T.nodes.new("ShaderNode" + x) for x in ("TexCoord", "SeparateXYZ", "ValToRGB", "MapRange"))
    mr.inputs[1].default_value = -1; T.links.new(tc.outputs["Generated"], sp.inputs[0]); T.links.new(sp.outputs[2], mr.inputs[0]); T.links.new(mr.outputs[0], rp.inputs[0]); T.links.new(rp.outputs[0], bg.inputs[0])
    e = rp.color_ramp.elements; e[0].color = (1, .84, .72, 1); e[1].color = (1, 1, 1, 1); q = e.new(.5); q.color = (.55, .53, .52, 1); bg.inputs[1].default_value = .75
    def area(at, size, power, cor=(1, 1, 1)):
        l = bpy.data.lights.new("l", "AREA"); l.shape = "DISK"; l.size = size; l.energy = power; l.color = cor; o = bpy.data.objects.new("l", l); sc.collection.objects.link(o); o.location = at; o.rotation_euler = (-Vector(at)).to_track_quat("-Z", "Y").to_euler()
    area((-3.6, -4.6, 6.4), 3.6, 620, (1, .98, .95)); area((6, -3.4, 1.4), 3, 120, (1, .9, .82)); area((3.2, 4.8, 4.8), 3.2, 520); area((-5, 3, 1), 2.5, 120, (.9, .95, 1))
    cam = bpy.data.cameras.new("c"); co = bpy.data.objects.new("c", cam); sc.collection.objects.link(co); sc.camera = co; return sc, co
def mira(co, elev=20, giro=0):
    """altura da câmera em graus (20 padrão; 35-55 para prato visto de cima)"""
    d = Vector((math.sin(R(giro)) * math.cos(R(elev)), -math.cos(R(giro)) * math.cos(R(elev)), math.sin(R(elev)))); co.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler(); co.location = d * 11
def enquadra(sc, cam, folga=1.03):
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); P = []
    for o in sc.objects:
        if o.type in ("MESH", "CURVE") and not o.hide_render:
            e = o.evaluated_get(dg); m = e.to_mesh(); a = np.empty(len(m.vertices) * 3, np.float32); m.vertices.foreach_get("co", a); M = np.array(o.matrix_world); P.append(a.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]); e.to_mesh_clear()
    P = np.concatenate(P); s0 = max(P.max(0) - P.min(0)); k = 2.6 / s0  # tudo no mesmo tamanho para a luz render igual
    raiz = bpy.data.objects.new("raiz", None); sc.collection.objects.link(raiz); c0 = (P.max(0) + P.min(0)) / 2
    for o in list(sc.objects):
        if o.parent is None and o.type in ("MESH", "CURVE", "EMPTY") and o is not raiz: o.parent = raiz
    raiz.scale = (k,) * 3; raiz.location = [-x * k for x in c0]; P = (P - c0) * k; bpy.context.view_layer.update()
    for _ in range(6):
        M = np.array(cam.matrix_world.inverted()); q = P @ M[:3, :3].T + M[:3, 3]; s = q[:, :2] / -q[:, 2:]; a, b = s.min(0), s.max(0); c = (a + b) / 2
        cam.location += cam.matrix_world.to_3x3() @ Vector((c[0] * 11, c[1] * 11, 0)); cam.data.angle = 2 * math.atan(max(b - a) / 2 * folga); bpy.context.view_layer.update()

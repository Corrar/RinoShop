"""Motor: transforma uma descrição (dict) em geometria Blender. Medidas em mm.
Frente = -Y, direita (lado visível na câmera) = +X, cima = +Z."""
import bpy, bmesh, math, os
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
import texturas as TX

def hexlin(h, piso=0.0):
    h = h.lstrip("#"); out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255; c = c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4; out.append(max(piso, min(.86, c)))
    return tuple(out)
def rgb(h): h = h.lstrip("#"); return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))

_M = {}
def plast(cor, rough=.42, brilho=0.0, metal=0.0, emit=0.0):
    k = (cor, rough, brilho, metal, emit)
    if k in _M: return _M[k]
    m = bpy.data.materials.new("p" + cor); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; c = hexlin(cor, .006)
    b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = brilho; b.inputs['Coat Roughness'].default_value = .12
    if emit: b.inputs['Emission Color'].default_value = (*c, 1); b.inputs['Emission Strength'].default_value = emit
    _M[k] = m; return m

def mimg(path, rough=.6, emit=0.0, alpha=False, papel=False):
    k = (path, rough, emit, alpha, papel)
    if k in _M: return _M[k]
    m = bpy.data.materials.new("i"); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(path); t.extension = 'EXTEND'
    b.inputs['Roughness'].default_value = rough
    if emit:
        b.inputs['Base Color'].default_value = (.01, .01, .01, 1); nt.links.new(t.outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = emit
    else: nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    if papel: nt.links.new(t.outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = .20
    if alpha: nt.links.new(t.outputs['Alpha'], b.inputs['Alpha'])
    _M[k] = m; return m

ESCURO = "#0b0b0c"

# ---------- malhas ----------
def objeto(nome, bm, mats, suave=30):
    me = bpy.data.meshes.new(nome); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(nome, me); bpy.context.scene.collection.objects.link(ob)
    for m in (mats if isinstance(mats, (list, tuple)) else [mats]): me.materials.append(m)
    suaviza(ob, suave); return ob

def suaviza(ob, ang=30):
    me = ob.data
    for p in me.polygons: p.use_smooth = True
    me.use_auto_smooth = True; me.auto_smooth_angle = math.radians(ang)

def pesa(ob):
    """normais ponderadas: faces planas ficam planas depois dos cortes"""
    suaviza(ob); m = ob.modifiers.new("w", 'WEIGHTED_NORMAL'); m.mode = 'FACE_AREA'; m.weight = 100; m.keep_sharp = True; aplica(ob)

def aplica(ob):
    dg = bpy.context.evaluated_depsgraph_get(); dg.update()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg)); ob.modifiers.clear(); ob.data = me; return ob

def arredonda(pts, seg=9):
    """pts: [(x,y,r)] -> contorno com cantos em arco"""
    out = []; n = len(pts)
    for i in range(n):
        p = Vector(pts[i][:2]); r = pts[i][2]; a = Vector(pts[i - 1][:2]) - p; b = Vector(pts[(i + 1) % n][:2]) - p
        la, lb = a.length, b.length; a.normalize(); b.normalize()
        th = math.acos(max(-1, min(1, a.dot(b))))
        if r < .05 or th > math.pi - .02: out.append(p); continue
        t = min(r / math.tan(th / 2), la * .49, lb * .49); r = t * math.tan(th / 2)
        c = p + (a + b).normalized() * (r / math.sin(th / 2)); s = p + a * t - c; e = p + b * t - c
        a0 = math.atan2(s.y, s.x); da = math.atan2(e.y, e.x) - a0
        while da > math.pi: da -= 2 * math.pi
        while da < -math.pi: da += 2 * math.pi
        for k in range(seg + 1): out.append(c + Vector((math.cos(a0 + da * k / seg), math.sin(a0 + da * k / seg))) * r)
    limpo = [out[0]]
    for q in out[1:]:
        if (q - limpo[-1]).length > .02: limpo.append(q)
    if (limpo[0] - limpo[-1]).length < .02: limpo.pop()
    return limpo

EIXO = dict(x=lambda u, v, w: (w, u, v), y=lambda u, v, w: (u, w, v), z=lambda u, v, w: (u, v, w))
def extruda(cont, a, b, eixo="x"):
    bm = bmesh.new(); f = EIXO[eixo]
    A = [bm.verts.new(f(p[0], p[1], a)) for p in cont]; B = [bm.verts.new(f(p[0], p[1], b)) for p in cont]; n = len(cont)
    bm.faces.new(A); bm.faces.new(B)
    for i in range(n): bm.faces.new((A[i], A[(i + 1) % n], B[(i + 1) % n], B[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return bm

def chanfra(ob, w, seg=5):
    if w <= 0: return ob
    m = ob.modifiers.new("b", 'BEVEL'); m.width = w; m.segments = seg; m.limit_method = 'ANGLE'; m.angle_limit = math.radians(42); m.harden_normals = False
    aplica(ob); b = _copia(ob); bmesh.ops.remove_doubles(b, verts=b.verts, dist=min(.03, w * .02)); b.to_mesh(ob.data); b.free(); return ob   # arestas minúsculas quebram o booleano

def volume(ob): b = _copia(ob); v = abs(b.calc_volume()); b.free(); return v

def boole(ob, cort, op, modo=0):
    m = ob.modifiers.new("x", 'BOOLEAN'); m.object = cort; m.operation = op; m.solver = 'FAST' if modo == 1 else 'EXACT'; m.use_self = modo == 2; aplica(ob); suaviza(ob); return ob

def recua(poly, g):
    """encolhe polígono convexo/simples em g mm"""
    n = len(poly); P = [Vector(p) for p in poly]; area = sum(P[i].x * P[(i + 1) % n].y - P[(i + 1) % n].x * P[i].y for i in range(n)); s = 1 if area > 0 else -1; out = []
    for i in range(n):
        a, b, c = P[i - 1], P[i], P[(i + 1) % n]; d1 = (b - a).normalized(); d2 = (c - b).normalized()
        n1 = Vector((-d1.y, d1.x)) * s; n2 = Vector((-d2.y, d2.x)) * s; k = 1 + n1.dot(n2); out.append(b + (n1 + n2) * (g / max(k, .2)))
    return out

# ---------- peças ----------
class Peca:
    """prisma arredondado + tampas + recortes + detalhes"""
    def __init__(s, d, objs):
        s.objs = objs; L, A, P = d["dim"]; s.dim = Vector((L, P, A)); s.off = Vector(d.get("pos", (0, 0, 0))); eixo = d.get("eixo", "x")
        cor = d["cor"]; mat = plast(cor, d.get("rugos", .42), d.get("brilho", 0)); esc = plast(d.get("cor_dentro", ESCURO), .6)
        canto = d.get("canto", 4); R = d.get("raio", canto)
        U, V, W = {"x": (P, A, L), "y": (L, A, P), "z": (L, P, A)}[eixo]
        perf = d.get("perfil") or [[0, 0, R], [0, 1, R], [1, 1, R], [1, 0, R]]
        v0 = 0 if eixo != "z" else -V / 2
        cont = arredonda([((p[0] - .5) * U, v0 + p[1] * V, max(p[2] if len(p) > 2 else 0, canto * 1.05)) for p in perf], d.get("seg", 9))
        lo, hi = (-W / 2, W / 2) if eixo != "z" else (0, W)
        ob = objeto("corpo", extruda(cont, lo, hi, eixo), [mat, esc]); chanfra(ob, canto)
        af = d.get("afina")
        if af:
            for v in ob.data.vertices: k = 1 - (1 - af) * v.co.z / A; v.co.x *= k; v.co.y *= (1 - (1 - af) * .6 * v.co.z / A)
        suaviza(ob)
        s.bvh = BVHTree.FromPolygons([v.co.copy() for v in ob.data.vertices], [tuple(p.vertices) for p in ob.data.polygons])
        for r in d.get("recortes", []):
            fr = s.quadro(r["face"]); O, u, v, n, fw, fh = fr; c = O + u * r["x"] * fw + v * r["y"] * fh; pr = r.get("prof", 10)
            bm = extruda(arredonda([(-r["w"] / 2, -r["h"] / 2, r.get("r", 2)), (-r["w"] / 2, r["h"] / 2, r.get("r", 2)), (r["w"] / 2, r["h"] / 2, r.get("r", 2)), (r["w"] / 2, -r["h"] / 2, r.get("r", 2))], 5), -pr, 60, "z")
            for f in bm.faces: f.material_index = 1
            k = objeto("k", bm, [mat, plast(r.get("cor", ESCURO), .6)]); k.data.transform(Matrix((( u.x, v.x, n.x, c.x), (u.y, v.y, n.y, c.y), (u.z, v.z, n.z, c.z), (0, 0, 0, 1))))
            if "cor" in r: ob.data.materials[1] = plast(r["cor"], .6)
            boole(ob, k, 'DIFFERENCE'); bpy.data.objects.remove(k)
        for t in d.get("tampas", []):
            g = t.get("folga", max(.5, .0055 * max(L, A, P))); reg = [((p[0] - .5) * P, p[1] * A) for p in t["reg"]]; x0, x1 = t.get("x", (-.2, 1.2))
            def caixa(poly, e, mi=0):
                bm = extruda(poly, (x0 - .5) * L + e, (x1 - .5) * L - e, "x")
                for f in bm.faces: f.material_index = mi
                return objeto("k", bm, [mat, esc])
            v0 = volume(ob); orig = ob.data.copy(); melhor = None
            for modo in (0, 2, 1):      # alguns corpos falham no booleano exato: tenta outros e fica com o que conserva volume
                tp = objeto("tampa", _copia(ob), [plast(t.get("cor") or cor, t.get("rugos", .42), t.get("brilho", d.get("brilho", 0))), ob.data.materials[1]])
                k1 = caixa(recua(reg, g / 2), g / 2); k2 = caixa(recua(reg, -g / 2), -g / 2, 1)
                boole(tp, k1, 'INTERSECT', modo); boole(ob, k2, 'DIFFERENCE', modo)
                for k in (k1, k2): bpy.data.objects.remove(k)
                e = abs((volume(tp) + volume(ob)) / v0 - 1) if tp.data.polygons and ob.data.polygons else 9
                if e < .10: break
                print(f"@@ booleano modo {modo} erro {e:.2f}, tentando outro", flush=True)
                if modo != 1: bpy.data.objects.remove(tp); ob.data = orig.copy()
            c = sum((Vector(b) for b in tp.bound_box), Vector()) / 8
            if t.get("salto"): tp.data.transform(Matrix.Translation(c) @ Matrix.Diagonal((1 + 2 * t["salto"] / L, 1 + 2 * t["salto"] / P, 1 + 2 * t["salto"] / A, 1)) @ Matrix.Translation(-c))
            pesa(tp); objs.append((tp, s.off))
        pesa(ob); objs.append((ob, s.off)); s.cam = []
        for q in d.get("det", []): s.detalhe(q)

    def quadro(s, face):
        L, P, A = s.dim; X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
        return dict(frente=(Vector((-L / 2, -P / 2, 0)), X, Z, -Y, L, A), topo=(Vector((-L / 2, -P / 2, A)), X, Y, Z, L, P), direita=(Vector((L / 2, -P / 2, 0)), Y, Z, X, P, A),
                    esquerda=(Vector((-L / 2, P / 2, 0)), -Y, Z, -X, P, A), tras=(Vector((L / 2, P / 2, 0)), -X, Z, Y, L, A))[face]

    def raio(s, face, a, b):
        """a,b em mm no plano da face -> ponto e normal na superfície"""
        O, u, v, n, fw, fh = s.quadro(face); q = O + u * a + v * b
        h = s.bvh.ray_cast(q + n * 30, -n, 2000)
        return (h[0], h[1]) if h[0] is not None else (None, n)

    def base(s, face, x, y):
        """altura já ocupada por painéis naquele ponto"""
        O, u, v, n, fw, fh = s.quadro(face); return max([c[5] for c in s.cam if c[0] == face and abs(x - c[1]) * fw < c[3] / 2 and abs(y - c[2]) * fh < c[4] / 2] or [0])

    def decal(s, face, x, y, w, h, r, mat, esp=.4, sobe=.05, uv=False, N=12):
        """mancha/painel que acompanha a curvatura da superfície"""
        sobe += s.base(face, x, y); s.cam.append((face, x, y, w, h, sobe + esp))
        O, u, v, n, fw, fh = s.quadro(face); cx, cy = x * fw, y * fh; r = min(r, w / 2 - .01, h / 2 - .01); bm = bmesh.new(); lay = bm.loops.layers.uv.new()
        vs = [] ; r = max(r, .01)
        for k in range(5): vs.append(r * (1 - math.cos(math.pi / 2 * k / 5)))
        meio = [r + (h - 2 * r) * k / N for k in range(N + 1)]; vs = vs + meio + [h - q for q in reversed(vs)]
        grid = []; ult = s.raio(face, cx, cy)[0] or O; uvs = {}
        for q in vs:
            e = min(q, h - q); hw = w / 2 - (r - math.sqrt(max(0, r * r - (r - e) ** 2)) if e < r else 0); hw = max(hw, .02); lin = []
            for i in range(N + 1):
                a = -hw + 2 * hw * i / N; p, nn = s.raio(face, cx + a, cy - h / 2 + q)
                if p is None: base = O + u * (cx + a) + v * (cy - h / 2 + q); p = base + n * ((ult - base).dot(n)); nn = n
                vt = bm.verts.new(p + nn * sobe); uvs[vt] = ((a + w / 2) / w, q / h); lin.append(vt)
            grid.append(lin)
        for j in range(len(grid) - 1):
            for i in range(N):
                f = bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
                for l in f.loops: l[lay].uv = uvs[l.vert]
        bm.normal_update()
        if sum((f.normal.dot(n) for f in bm.faces)) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
        ob = objeto("decal", bm, mat)
        if esp: m = ob.modifiers.new("s", 'SOLIDIFY'); m.thickness = esp; m.offset = 1; aplica(ob); suaviza(ob)
        s.objs.append((ob, s.off)); return ob

    def solto(s, face, x, y, bm, mat, suave=30, sobe=0):
        sobe += s.base(face, x, y)
        """objeto pequeno (z = para fora) assentado na normal da superfície"""
        O, u, v, n, fw, fh = s.quadro(face); p, nn = s.raio(face, x * fw, y * fh); p = p or (O + u * x * fw + v * y * fh)
        uu = (u - nn * u.dot(nn)).normalized(); vv = nn.cross(uu)
        ob = objeto("solto", bm, mat, suave); p = p + nn * sobe
        ob.data.transform(Matrix(((uu.x, vv.x, nn.x, p.x), (uu.y, vv.y, nn.y, p.y), (uu.z, vv.z, nn.z, p.z), (0, 0, 0, 1)))); s.objs.append((ob, s.off)); return ob

    def detalhe(s, q):
        t = q["t"]; f = q.get("face", "frente"); x, y = q.get("x", .5), q.get("y", .5); w = q.get("w", 8); h = q.get("h", w); r = q.get("r", min(w, h) / 2 if t in ("botao", "led") else 1.5); cor = q.get("cor")
        def placa(w, h, r, z0, z1, b):
            r = min(r, w / 2 * .999, h / 2 * .999); o = objeto("t", extruda(arredonda([(-w / 2, -h / 2, r), (-w / 2, h / 2, r), (w / 2, h / 2, r), (w / 2, -h / 2, r)], 8), z0, z1, "z"), plast("#888888"))
            chanfra(o, b, 3); bm = _copia(o); bpy.data.objects.remove(o); return bm
        if t == "botao":
            a = q.get("alt", max(.8, min(w, h) * .12)); fo = q.get("aro", max(.5, min(w, h) * .06))
            if fo: s.solto(f, x, y, placa(w + 2 * fo, h + 2 * fo, r + fo, -.5, .15, 0), plast(q.get("cor_aro", ESCURO), .5))
            s.solto(f, x, y, placa(w, h, r, -.5, a, min(a * .6, min(w, h) * .12)), plast(cor or "#2a2a2c", .38, q.get("brilho", 0), q.get("metal", 0), q.get("luz", 0)))
            if q.get("g"):
                k = q.get("gs", .62) * min(w, h); s.imagem(f, x, y, k, k, TX.glifo(q["g"], rgb(q.get("cor_g", "#ffffff"))), a + .05)
        elif t == "led":
            e = q.get("luz", 1.5); s.solto(f, x, y, placa(w * 1.5, h * 1.5 if h != w else w * 1.5, r * 1.5, -.5, .12, 0), plast(ESCURO, .4))
            s.solto(f, x, y, placa(w, h, r, -.5, .4, .1), plast(cor or "#25e06a", .3, 0, 0, e))
        elif t == "painel": s.decal(f, x, y, w, h, r, plast(cor or "#161618", q.get("rugos", .4), q.get("brilho", 0), q.get("metal", 0)), q.get("esp", .5))
        elif t == "fenda":
            if q.get("aro", 1): s.decal(f, x, y, w + 5, h + 4, 2, plast(q.get("cor_aro", "#1c1c1e"), .4), .6)
            s.decal(f, x, y, w, h, min(h / 2, 1.5), plast("#030303", .8), .75)
            if q.get("serra"): s.decal(f, x, y + q["serra"] * h / 2 / s.quadro(f)[5], w * .97, max(.8, h * .22), .2, plast("#74777c", .5, 0, .6), 1.4)
        elif t == "janela": s.decal(f, x, y, w, h, r, plast(cor or "#20262b", .12, 1.0), q.get("esp", .5))
        elif t == "tela":
            m = q.get("moldura", 2)
            if m: s.decal(f, x, y, w + 2 * m, h + 2 * m, r + m, plast(q.get("cor_moldura", "#08080a"), .15, 1), .4)
            s.decal(f, x, y, w, h, r, mimg(TX.tela(w, h, q.get("tipo", "pos"), rgb(cor or "#2f6fed")), .2, q.get("luz", .85)), 0, .6)
        elif t == "glifo": s.imagem(f, x, y, w, h, TX.glifo(q["g"], rgb(cor or "#ffffff")), q.get("sobe", .8))
        elif t == "grade":     # ranhuras de ventilação: n linhas, passo em mm; dir 'h' ou 'v'
            n, ps = q.get("n", 6), q.get("passo", 5); fr = s.quadro(f)
            for i in range(n):
                k = (i - (n - 1) / 2) * ps
                if q.get("dir", "h") == "h": s.decal(f, x, y + k / fr[5], w, q.get("esp", 1.6), .8, plast(cor or ESCURO, .7), 0, .12, N=8)
                else: s.decal(f, x + k / fr[4], y, q.get("esp", 1.6), h, .8, plast(cor or ESCURO, .7), 0, .12, N=8)
        elif t == "teclado":   # maquininha: w,h totais; linhas de teclas
            fr = s.quadro(f); L = q.get("teclas", ["123", "456", "789", "x0o"]); nl = len(L); tw = w / 3; th = h / nl; esp = q.get("cores", {"x": "#d8413a", "<": "#e8b32a", "o": "#2fa65a"})
            for j, li in enumerate(L):
                for i, c in enumerate(li):
                    s.detalhe(dict(t="botao", face=f, x=x + (i - 1) * tw / fr[4], y=y + ((nl - 1) / 2 - j) * th / fr[5], w=tw * .82, h=th * .72, r=min(tw, th) * .2, cor=esp.get(c, cor or "#3a3b40"), aro=.01, alt=1.3, g={"o": "ok"}.get(c, c), gs=.85, cor_g=("#ffffff" if c in esp else q.get("cor_g", "#ffffff"))))
        elif t == "relevo":    # placa saliente grossa que segue a superfície
            s.decal(f, x, y, w, h, r, plast(cor or "#333336", q.get("rugos", .42), q.get("brilho", 0)), q.get("esp", 3))

    def imagem(s, f, x, y, w, h, path, sobe):
        bm = bmesh.new(); lay = bm.loops.layers.uv.new(); v = [bm.verts.new((a * w / 2, b * h / 2, 0)) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; fc = bm.faces.new(v)
        for l, u in zip(fc.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): l[lay].uv = u
        s.solto(f, x, y, bm, mimg(path, .5, 0, True), sobe=sobe)

def _copia(ob): bm = bmesh.new(); bm.from_mesh(ob.data); return bm

def cilindro(d, objs):
    """botão giratório, rolo, pé: r, comp, eixo, pos (centro), cor, canto, estrias"""
    n = 48; r = d["r"]; e = d.get("estrias", 0)
    c = [((r - (e if (i // 2) % 2 else 0)) * math.cos(2 * math.pi * i / n), (r - (e if (i // 2) % 2 else 0)) * math.sin(2 * math.pi * i / n)) for i in range(n)]
    ob = objeto("cil", extruda(c, -d["comp"] / 2, d["comp"] / 2, d.get("eixo", "x")), plast(d.get("cor", "#222224"), d.get("rugos", .42), 0, d.get("metal", 0)))
    if not e: chanfra(ob, d.get("canto", min(r, d["comp"]) * .12), 3); suaviza(ob)
    objs.append((ob, Vector(d["pos"])))

def tubo(d, objs):
    """alça/cabo: pontos [x,y,z], r, achata"""
    cu = bpy.data.curves.new("t", 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = d["r"]; cu.bevel_resolution = 5; cu.resolution_u = 16; cu.use_fill_caps = True
    P = d["pts"]; sp = cu.splines.new('NURBS'); sp.points.add(len(P) - 1)
    for i, p in enumerate(P): sp.points[i].co = (*p, 1)
    sp.use_endpoint_u = True; sp.order_u = 3
    ob = bpy.data.objects.new("tubo", cu); bpy.context.scene.collection.objects.link(ob); aplica_curva = bpy.data.meshes.new_from_object(ob); bpy.data.objects.remove(ob)
    o2 = bpy.data.objects.new("tubo", aplica_curva); bpy.context.scene.collection.objects.link(o2); o2.data.materials.clear(); o2.data.materials.append(plast(d.get("cor", "#333336"), .5)); suaviza(o2, 60); objs.append((o2, Vector((0, 0, 0))))

def papel(p, peca, objs):
    """p: face,x,y (de onde sai), larg, comp, ang:[inicio,fim] (0=para a frente, 90=para cima, negativo=caindo), tipo, dentro"""
    f = p.get("face", "topo"); fr = peca.quadro(f); q, _ = peca.raio(f, p.get("x", .5) * fr[4], p.get("y", .5) * fr[5]); q = q if q is not None else fr[0] + fr[1] * p.get("x", .5) * fr[4] + fr[2] * p.get("y", .5) * fr[5]
    q = q + Vector((0, p.get("dy", 0), p.get("dz", 0))); a0, a1 = p.get("ang", (88, 96)); L, C = p["larg"], p["comp"]; de = p.get("dentro", 6); N = 28
    vis = max(10, C); img = TX.PAPEIS[p.get("tipo", "cupom")](L, vis); cai = p.get("vira", a1 < 30)
    bm = bmesh.new(); lay = bm.loops.layers.uv.new(); pos = q.copy(); d0 = Vector((0, -math.cos(math.radians(a0)), math.sin(math.radians(a0)))); pos -= d0 * de; rows = []; tt = []
    st = C / N; pts = [pos.copy()]; pos = q.copy(); pts.append(pos.copy()); T = [0, 0]
    for i in range(N):
        k = (i + .5) / N; k = k ** p.get("curva", 1.3); a = math.radians(a0 + (a1 - a0) * k); pos = pos + Vector((0, -math.cos(a), math.sin(a))) * st; pts.append(pos.copy()); T.append((i + 1) / N)
    for c in pts: rows.append([bm.verts.new(c + Vector((L * (j / 6 - .5), 0, 0))) for j in range(7)])
    for i in range(len(rows) - 1):
        for j in range(6):
            fc = bm.faces.new((rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]))
            for l, (ii, jj) in zip(fc.loops, ((i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j))): v = T[ii]; l[lay].uv = (jj / 6, 1 - v if cai else v)
    ob = objeto("papel", bm, mimg(img, .85, papel=True), 60); m = ob.modifiers.new("s", 'SOLIDIFY'); m.thickness = max(.25, L * .004); m.offset = 0; aplica(ob); suaviza(ob, 60); objs.append((ob, peca.off))

# ---------- montagem ----------
def monta(spec):
    objs = []; pecas = []
    for d in spec["pecas"]:
        t = d.get("tipo", "prisma")
        if t == "prisma":
            ini = len(objs); pc = Peca(d, objs); pecas.append(pc)
            for p in ([d["papel"]] if isinstance(d.get("papel"), dict) else d.get("papel") or []): papel(p, pc, objs)
            if d.get("gira"):
                gx, gy, gz = [math.radians(a) for a in d["gira"]]; M = Matrix.Rotation(gz, 4, 'Z') @ Matrix.Rotation(gy, 4, 'Y') @ Matrix.Rotation(gx, 4, 'X')
                for o, _ in objs[ini:]: o.data.transform(M)
        elif t == "cil": cilindro(d, objs)
        elif t == "tubo": tubo(d, objs)
    raiz = bpy.data.objects.new("raiz", None); bpy.context.scene.collection.objects.link(raiz)
    M = Matrix.Rotation(math.radians(spec.get("inclina", 0)), 4, 'X')
    for o, off in objs: o.data.transform(M @ Matrix.Translation(off)); o.parent = raiz
    zs = min(v.co.z for o, _ in objs for v in o.data.vertices)
    for o, _ in objs: o.data.transform(Matrix.Translation((0, 0, -zs))); o.data.update()
    return raiz, [o for o, _ in objs]

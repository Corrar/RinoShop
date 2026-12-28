from kit import *

def pinta(o, m, fn):
    """cor por vértice: fn(x, y, z, nz) em numpy -> (n, 3) linear; liga a cor na base do material"""
    me = o.data; n = len(me.vertices); a = np.empty(n * 3, np.float32); me.vertices.foreach_get("co", a); a = a.reshape(-1, 3)
    q = np.empty(n * 3, np.float32); me.vertices.foreach_get("normal", q); c = np.ones((n, 4), np.float32); c[:, :3] = np.clip(fn(a[:, 0], a[:, 1], a[:, 2], q.reshape(-1, 3)[:, 2]), 0, 1)
    t = me.color_attributes.new("Cor", "FLOAT_COLOR", "POINT"); t.data.foreach_set("color", c.ravel()); usa(m); return o
def usa(m):
    T = m.node_tree; t = T.nodes.get("Cor") or T.nodes.new("ShaderNodeVertexColor"); t.name = "Cor"; t.layer_name = "Cor"; T.links.new(t.outputs[0], T.nodes["Principled BSDF"].inputs["Base Color"])
def cor(h): return np.array(lin(h)[:3])
def mistura(a, b, t): t = np.clip(t, 0, 1)[:, None]; return a * (1 - t) + b * t
def passo(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def ruido(x, y, z, e): return np.array([noise.noise(Vector((a * e, b * e, c * e))) for a, b, c in zip(x, y, z)])
def raio(m, paradas):
    """cor pela distância ao eixo Z do objeto: [(raio, cor)...] com raio até 2"""
    T = m.node_tree; N, L = T.nodes, T.links; co = N.new("ShaderNodeTexCoord"); mp = N.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (1, 1, 0); v = N.new("ShaderNodeVectorMath"); v.operation = "LENGTH"
    d = N.new("ShaderNodeMath"); d.operation = "MULTIPLY"; d.inputs[1].default_value = .5; r = N.new("ShaderNodeValToRGB"); e = r.color_ramp.elements; e[0].position, e[0].color = paradas[0][0] / 2, lin(paradas[0][1]); e[1].position, e[1].color = paradas[-1][0] / 2, lin(paradas[-1][1])
    for p, c in paradas[1:-1]: q = e.new(p / 2); q.color = lin(c)
    L.new(co.outputs["Object"], mp.inputs[0]); L.new(mp.outputs[0], v.inputs[0]); L.new(v.outputs["Value"], d.inputs[0]); L.new(d.outputs[0], r.inputs[0]); L.new(r.outputs[0], N["Principled BSDF"].inputs["Base Color"]); return m
def junta(forma, poses, material, cores=None, pai=None):
    """muitas cópias numa malha só. forma = (vértices, faces); poses = [(posição, Quaternion, escala)]"""
    V, F = forma; V = np.array(V); vs, fs, cs = [], [], []
    for i, (p, q, s) in enumerate(poses):
        M = np.array(q.to_matrix()); k = i * len(V); vs.append((V * s) @ M.T + np.array(p)); fs += [tuple(a + k for a in f) for f in F]
        if cores is not None: cs.append(np.tile(np.append(cores[i], 1), (len(V), 1)))
    o = malha(np.concatenate(vs), fs, material, pai=pai, angulo=180)
    if cores is not None: t = o.data.color_attributes.new("Cor", "FLOAT_COLOR", "POINT"); t.data.foreach_set("color", np.concatenate(cs).astype(np.float32).ravel()); usa(material)
    return o
def grao(a, b, c, n=12, m=8, curva=0.):
    """elipsoide comprido em X; curva dobra (feijão)"""
    vs, fs = [(-a, 0, 0)], []
    for i in range(1, m):
        t = math.pi * i / m; x = -a * math.cos(t); r = math.sin(t) ** .8
        for j in range(n): w = 2 * math.pi * j / n; vs.append((x, b * r * math.cos(w) - curva * (1 - (x / a) ** 2) + curva * .5, c * r * math.sin(w)))
    vs.append((a, 0, 0)); u = len(vs) - 1
    for j in range(n):
        k = (j + 1) % n; fs.append((0, 1 + k, 1 + j)); fs.append((u, 1 + (m - 2) * n + j, 1 + (m - 2) * n + k))
        for i in range(m - 2): fs.append((1 + i * n + j, 1 + i * n + k, 1 + (i + 1) * n + k, 1 + (i + 1) * n + j))
    return vs, fs

def monta(cam):
    mira(cam, 40); g = vazio(rot=(0, 0, 0)); rnd = random.Random(5)
    # prato: louça creme com faixa coral
    louca = raio(mat("#FFF6E8", rough=.25, coat=.12, coat_rough=.4, spec=.3, sss=.05), [(0, "#FFEFD9"), (1.32, "#FFEFD9"), (1.332, "#E8321C"), (1.455, "#E8321C"), (1.467, "#FFEFD9"), (2, "#FFEFD9")])
    torno([(0, -.1), (.86, -.1), (.9, -.14), (.97, -.14), (1.0, -.09), (1.22, .0), (1.49, .19), (1.555, .25), (1.56, .3), (1.51, .315), (1.4, .255), (1.27, .18), (1.18, .07), (1.08, .01), (.9, 0), (0, 0)], louca, n=128, pai=g, sub=2)

    # comida: grupo um pouco menor que o prato, para a faixa coral aparecer inteira
    g = vazio((0, .0, -.02), pai=g, esc=(.92, .92, 1.03)); fundo = lambda x, y: float(np.interp(.9 * math.hypot(x, y), (1.08, 1.18, 1.27, 1.4, 1.51), (.01, .07, .18, .255, .315))) / .9
    # arroz: monte com grãos soltinhos
    def monte(cx, cy, rx, ry, h, e=.62):
        def z(x, y):
            q = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2; return fundo(x, y) + h * max(0, 1 - q) ** e * (1 + .16 * noise.noise(Vector((x * 2.2, y * 2.2, h))))
        return z
    def normal(z, x, y, e=.03): return Vector((z(x - e, y) - z(x + e, y), z(x, y - e) - z(x, y + e), 2 * e)).normalized()
    def cobre(z, cx, cy, rx, ry, qtd, dist, tam, incl, var=.0):
        P, tenta = [], 0
        while len(P) < qtd and tenta < qtd * 60:
            tenta += 1; a, r = rnd.uniform(0, 2 * math.pi), math.sqrt(rnd.random()) * .985; x, y = cx + rx * r * math.cos(a), cy + ry * r * math.sin(a); p = Vector((x, y, z(x, y)))
            if all((p - w[0]).length > dist for w in P): n = normal(z, x, y); P.append((p, n))
        out = []
        for p, n in P:
            t = n.cross(Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-.3, .3)))).normalized(); t = (t + n * rnd.uniform(-incl, incl)).normalized(); b = n.cross(t).normalized(); M = Matrix((t, b, t.cross(b))).transposed()
            out.append((p + n * rnd.uniform(0, var), M.to_quaternion() , tam * rnd.uniform(.88, 1.14)))
        return out
    def base(z, cx, cy, rx, ry, m, baixa=.03):
        def f(u, v): a = 2 * math.pi * u; x, y = cx + rx * v * math.cos(a), cy + ry * v * math.sin(a); return (x, y, max(z(x, y) - baixa, fundo(x, y) - .01))
        return superficie(f, 64, 20, m, pai=g)
    arroz = mat("#FFFFFF", rough=.35, coat=.15, sss=.25, sss_cor=(1, .8, .6), sss_esc=.05); zm = monte(-.42, .42, .90, .78, 1.22); no = Matrix.Rotation(R(9), 3, "Y") @ Matrix.Rotation(R(17), 3, "X") @ Vector((0, 0, 1)); EO = (.30, .06, .86)
    def za(x, y):  # o arroz cede embaixo do ovo
        z = zm(x, y); d = math.hypot(x - EO[0], y - EO[1]); p = EO[2] - (no.x * (x - EO[0]) + no.y * (y - EO[1])) / no.z - .13; return min(z, max(p + max(0, d - .66) * 2.5, fundo(x, y)))
    base(za, -.42, .42, .90, .78, mat("#E8CFA2", rough=.6, sss=.2))
    P = cobre(za, -.42, .42, .90, .78, 1500, .052, 1, .45, .012); junta(grao(.092, .031, .029, 8, 7), P, arroz, [cor(rnd.choice(("#FFF7E6", "#FFF0D6", "#FBE8C6"))) for _ in P], g)

    # feijão com caldo
    zf = monte(-.55, -.58, .66, .54, .52, .5); caldo = mat("#9A5226", rough=.12, coat=1, coat_rough=.05, sss=.1); base(zf, -.55, -.58, .7, .58, caldo, .0)
    fe = mat("#7A3216", rough=.25, coat=.7, coat_rough=.14, sss=.12, sss_cor=(1, .3, .1)); P = cobre(zf, -.55, -.58, .66, .54, 130, .125, 1, .25, .012)
    junta(grao(.125, .078, .068, 14, 10, .026), P, fe, [cor(rnd.choice(("#D08A52", "#C27A44", "#DA9A62", "#B86E3A"))) for _ in P], g)

    # bife grelhado: forma irregular com marcas da grelha
    def bife(X, Y, Z):
        a = np.arctan2(Y, X); rr = 1 + .07 * np.sin(2 * a + .6) + .05 * np.sin(3 * a + 2) + .025 * np.sin(5 * a); q = np.sqrt((X / .82) ** 2 + (Y / .56) ** 2) / rr
        d = (q - 1) * .56; w = np.abs(Z - .03 * np.sin(3 * X + 1) * np.cos(3 * Y)) - .13; k = .1; dd = np.sqrt(np.maximum(d + k, 0) ** 2 + np.maximum(w + k, 0) ** 2) + np.minimum(np.maximum(d + k, w + k), 0) - k
        lis = np.exp(-(((X * .82 + Y * .57 + .06) % .33 - .165) / .035) ** 2); return dd + .02 * lis * (Z > 0) + .012 * np.sin(17 * X + 3 * np.sin(9 * Y)) * np.sin(15 * Y + 2 * np.sin(11 * X))
    mb = mat("#8A3F1E", rough=.45, coat=.35, coat_rough=.25, sss=.06, bump=.55, bump_esc=13); b = sdf(bife, (-.95, -.7, -.2), (.95, .7, .2), mb, n=150, at=(.56, -.5, .27), rot=(12, -6, 30), pai=g, esc=1.08)
    def cb(x, y, z, nz):
        lis = np.exp(-(((x * .82 + y * .57 + .06) % .33 - .165) / .05) ** 4); n = ruido(x, y, z, 5); c = mistura(cor("#8E3F1E"), cor("#5A220F"), .5 + 1.1 * n); c = mistura(c, cor("#B0622E"), passo(.1, .3, -n) * .6)
        c = mistura(cor("#A0452C"), c, passo(-.02, .06, z)); return mistura(c, cor("#240C05"), lis * .92 * (z > .02))
    pinta(b, mb, cb)

    # ovo frito sobre o bife e o arroz
    cl = mat("#FFFFFF", rough=.2, coat=.7, coat_rough=.08, sss=.3, sss_cor=(1, .8, .6), sss_esc=.06)
    def clara(X, Y, Z):
        a = np.arctan2(Y, X); r = np.hypot(X, Y); rr = .56 * (1 + .1 * np.sin(3 * a + .5) + .06 * np.sin(5 * a + 2) + .03 * np.sin(9 * a)); h = .045 + .05 * np.exp(-(r / .3) ** 2) + .022 * np.exp(-((r - rr + .08) / .06) ** 2)
        return smin(np.maximum(np.abs(Z) - h, r - rr), 9 + 0 * r, .01)
    ov = vazio(EO, (17, 9, 0), g, 1.1); c = sdf(clara, (-.7, -.7, -.16), (.7, .7, .16), cl, n=130, blur=1.4, pai=ov)
    pinta(c, cl, lambda x, y, z, nz: mistura(cor("#FFFAF0"), cor("#EDB45F"), passo(.50, .66, np.hypot(x, y)) * .6))
    torno([(0, -.02), (.26, -.02), (.285, .05), (.27, .13), (.2, .205), (.1, .24), (0, .248)], mat("#FF9E00", rough=.1, coat=1, coat_rough=.03, sss=.35, sss_cor=(1, .45, .05)), n=48, at=(.02, .02, .05), pai=ov, sub=2)

    # salada: alface e tomate
    alf = mat("#7CC52B", rough=.36, coat=.3, sss=.35, sss_cor=(.5, 1, .2), cor2="#4E9B17", mancha=2.5, contraste=.7, bump=.25, bump_esc=7)
    def folha(s):
        def f(u, v):
            a, r = 2 * math.pi * u, .04 + .5 * v; w = v ** 2; return (r * math.cos(a), r * math.sin(a), w * (.085 * math.sin(9 * a + s) + .05 * math.sin(16 * a + 2 * s)) + .22 * v ** 2)
        return f
    for x, y, z, rx, ry, e, s in ((.66, .82, .50, 32, 10, 1.45, 0), (1.12, .84, .30, 30, 22, .95, 2), (.35, 1.0, .62, 38, 0, 1.0, 4)): poe(superficie(folha(s), 150, 10, alf, .025), (x, y, z), (rx, ry, 20 * s), g, e)
    tm = mat("#E3281A", rough=.16, coat=.9, sss=.3, sss_cor=(1, .2, .1))
    def ct(x, y, z, nz):
        r, a = np.hypot(x, y), np.arctan2(y, x); gomo = passo(.1, .14, r) * (1 - passo(.27, .3, r)) * passo(.25, .5, np.abs(np.sin(2.5 * a))); c = mistura(cor("#F0442C"), cor("#FF8A4A"), gomo * .75); return mistura(c, cor("#D91E12"), passo(.315, .335, r))
    for x, y, z, rx, ry, rz in ((.80, .50, .78, 50, 8, 0), (1.13, .24, .60, 42, 22, 40)):
        per = [(0, 0)] + [(.02 * i, 0) for i in range(1, 17)] + [(.35, .02), (.36, .05), (.35, .08)] + [(.02 * i, .1) for i in range(16, 0, -1)] + [(0, .1)]; pinta(torno(per, tm, n=96, at=(x, y, z), rot=(rx, ry, rz), pai=g, sub=1, esc=1.12), tm, ct)

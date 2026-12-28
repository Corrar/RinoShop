from kit import *
def rgb(h): return np.array(lin(h)[:3])
def mix(a, b, t): t = np.clip(np.asarray(t, float), 0, 1)[..., None]; return a * (1 - t) + b * t
def degrau(a, b, x): t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def pinta(o, cores):
    """cor por vértice ligada ao material do objeto"""
    me = o.data; c = me.color_attributes.new("cor", "FLOAT_COLOR", "POINT"); c.data.foreach_set("color", np.concatenate([np.clip(cores, 0, 1), np.ones((len(cores), 1))], 1).astype(np.float32).ravel())
    T = me.materials[0].node_tree
    if "atr" not in T.nodes:
        a = T.nodes.new("ShaderNodeAttribute"); a.name = "atr"; a.attribute_name = "cor"; T.links.new(a.outputs["Color"], T.nodes["Principled BSDF"].inputs["Base Color"])
    return o
def varre(pts, raio, material, cima=(0, 0, 1), nt=60, na=40, cor=None, pai=None, sub=1, esp=(1, 1)):
    """corpo por uma curva: raio(t, a) e cor(t, a) vetoriais; a=0 olha para `cima`"""
    P = np.array(pts, float); k = np.linspace(0, 1, len(P)); t = (1 - np.cos(np.linspace(0, math.pi, nt))) / 2 * .5 + np.linspace(0, 1, nt) * .5
    if len(P) > 2:
        from scipy.interpolate import CubicSpline; cs = CubicSpline(k, P); C, D = cs(t), cs(t, 1)
    else: C = P[0] + (P[1] - P[0]) * t[:, None]; D = np.repeat((P[1] - P[0])[None], nt, 0)
    D /= np.linalg.norm(D, axis=1, keepdims=True); a = np.linspace(0, 2 * math.pi, na, endpoint=False); u = np.array(cima, float); U = []
    for d in D: u = u - d * (u @ d); u /= np.linalg.norm(u); U.append(u)
    U = np.array(U); V = np.cross(D, U); T, A = np.meshgrid(t, a, indexing="ij"); Q = raio(T, A)
    X = C[:, None] + U[:, None] * (Q * np.cos(A) * esp[0])[..., None] + V[:, None] * (Q * np.sin(A) * esp[1])[..., None]
    fs = [(i * na + j, i * na + (j + 1) % na, (i + 1) * na + (j + 1) % na, (i + 1) * na + j) for i in range(nt - 1) for j in range(na)]; vs = np.concatenate([X.reshape(-1, 3), C[:1], C[-1:]]); n = nt * na
    fs += [((j + 1) % na, j, n) for j in range(na)] + [((nt - 1) * na + j, (nt - 1) * na + (j + 1) % na, n + 1) for j in range(na)]
    o = malha(vs, fs, material, pai=pai, angulo=180, sub=sub)
    if cor is not None: c = cor(T, A); pinta(o, np.concatenate([c.reshape(-1, 3), c[0, :1], c[-1, :1]]))
    return o
def ruido(X, Y, Z, e=1., s=0.): f = np.vectorize(lambda x, y, z: noise.noise((x * e + s, y * e - s, z * e + 2 * s))); return f(X, Y, Z)

# ------------------------------------------------------------------ sacola
def sacola(W, D, H, m, pai):
    r = .085; n = 300; per = 2 * (W - 2 * r) + 2 * (D - 2 * r) + 2 * math.pi * r
    def ponto(s):
        for (x0, y0, dx, dy, l) in ((-W / 2 + r, -D / 2, 1, 0, W - 2 * r), (W / 2, -D / 2 + r, 0, 1, D - 2 * r), (W / 2 - r, D / 2, -1, 0, W - 2 * r), (-W / 2, D / 2 - r, 0, -1, D - 2 * r)):
            if s < l: return (x0 + dx * s, y0 + dy * s, dy, -dx, s / l, dx != 0)
            s -= l; q = math.pi * r / 2
            if s < q: b = s / r; nx, ny = dy, -dx; return (x0 + dx * l + nx * r * (math.cos(b) - 1) + dx * r * math.sin(b), y0 + dy * l + ny * r * (math.cos(b) - 1) + dy * r * math.sin(b), nx * math.cos(b) + dx * math.sin(b), ny * math.cos(b) + dy * math.sin(b), -1, False)
            s -= q
        return (-W / 2 + r, -D / 2, 0, -1, 0, True)
    nv = 120; vs = []; rd = random.Random(11); dobras = []
    for _ in range(46): q = rd.uniform(0, math.pi); dobras.append((rd.uniform(0, per), rd.uniform(.1, H), math.cos(q), math.sin(q), rd.choice((-1, 1)) * rd.uniform(.028, .055), rd.uniform(.07, .24)))
    for j in range(nv + 1):
        v = j / nv
        for i in range(n):
            x, y, nx, ny, l, frente = ponto(per * i / n); b = 0
            if l >= 0:
                b = .1 * math.sin(math.pi * l) * math.sin(math.pi * min(1, v * 1.05)) ** .8
                if not frente: b += -.24 * max(0, 1 - abs(l - .5) * 3.2) * v ** 1.2
            h = per * i / n; z0 = H * v; w = 0
            for (hx, hz, dx, dz, am, lar) in dobras: d = (h - hx) * dx + (z0 - hz) * dz; f = -(h - hx) * dz + (z0 - hz) * dx; w += am * max(0, 1 - abs(d) / lar) * max(0, 1 - abs(f) / (lar * 3.2))
            b += w * min(1, v * 5 + .15); k = 1 + .05 * v; e = .07 * max(0, 1 - v * 14) ** 2
            z = H * v + (.022 * (2 * abs((i / 4) % 1 * 2 - 1) - 1) + .03 * math.sin(i * .05) if j == nv else 0)
            fo = -.02 * max(0, 1 - abs(z0 - H * .5) / .035); b += fo; vs.append((x * k + nx * (b - e), y * k + ny * (b - e), z))
    fs = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(nv) for i in range(n)] + [tuple(range(n))[::-1]]
    o = malha(vs, fs, m, pai=pai, angulo=180); s = o.modifiers.new("e", "SOLIDIFY"); s.thickness = .028; s.offset = -1; return o

def baguete(p, q, r, m, pai, cima=(0, -1, .2), cortes=6):
    L = np.linalg.norm(np.array(q) - p); c1, c2, c3, c4 = rgb("#DE8F38"), rgb("#B05A1C"), rgb("#FFDB9A"), rgb("#F2AE55")
    def corte(T, A):
        a = (A + math.pi) % (2 * math.pi) - math.pi; F = np.zeros_like(T); O = np.zeros_like(T)
        for i in range(cortes):
            tc = (i + .75) / (cortes + .5); s = (T - tc) * L - .3 * r * a * 1.6; lim = 1 - degrau(.75, 1.15, np.abs(a)); w = .078 * lim + 1e-4
            F += np.exp(-(s / w) ** 4) * lim; O += np.exp(-((s - .12) / .035) ** 2) * lim
        return F, O
    def raio(T, A): F, O = corte(T, A); return r * np.maximum(1 - np.abs(2 * T - 1) ** 3.4, 0) ** .5 * (1 + .0 * T) + .045 * F * r / .28 + .035 * O * r / .28
    def cor(T, A): F, O = corte(T, A); N = np.sin(T * 23 + 2 * np.cos(A)) * .5 + .5; c = mix(c1, c2, .25 + .35 * N + .5 * np.abs(2 * T - 1) ** 3); c = mix(c, c4, .5 * degrau(.0, -.8, -np.cos(A)) * 0); S = np.sin(T * 210 + 5 * np.sin(3 * A)) * np.sin(A * 17 + T * 60); c = mix(c, c4, .22 * degrau(.35, 1, S)); c = mix(c, mix(c4, c3, degrau(.45, .95, F)), degrau(.12, .5, F)); return mix(c, c2, O * .85)
    return varre([p, q], raio, m, cima, 170, 64, cor, pai, 1)

def banana(pts, r, m, pai, cima):
    am, vd, mr, am2 = rgb("#FFD21F"), rgb("#B9C22E"), rgb("#5A3512"), rgb("#F7B90A")
    def raio(T, A):
        q = r * (degrau(-.02, .22, T) * .62 + .38) * (1 - degrau(.8, .985, T) * .72); q = np.where(T < .1, r * .36 + (q - r * .36) * degrau(.02, .1, T), q); q = np.where(T > .995, q * .6, q); return q * (1 + .045 * np.cos(5 * A) + .012 * np.cos(10 * A))
    def cor(T, A): c = mix(am, am2, .5 + .5 * np.cos(5 * A)); c = mix(c, vd, (1 - degrau(.03, .2, T)) * .8 + degrau(.86, .95, T) * .35); return mix(c, mr, degrau(.955, .975, T))
    return varre(pts, raio, m, cima, 56, 50, cor, pai, 1)

def cenoura(topo, ponta, r, m, pai):
    rnd = random.Random(int(r * 1000)); an = [(rnd.uniform(.03, .9), rnd.uniform(0, 6.28), rnd.uniform(.5, 1.2)) for _ in range(26)]; o1, o2 = rgb("#FF7A12"), rgb("#D9500A")
    def ris(T, A): return sum(np.exp(-((T - t) / .006) ** 2) * degrau(math.cos(l), 1, np.cos(A - a)) for t, a, l in an)
    def raio(T, A): return r * (1 - .8 * T ** 1.5) * np.where(T < .16, .3 + .7 * np.sqrt(np.clip(1 - (1 - T / .16) ** 2, 0, 1)), 1) * np.where(T > .985, .6, 1) - .02 * np.clip(ris(T, A), 0, 1)
    return varre([topo, ponta], raio, m, (0, -1, 0), 130, 40, lambda T, A: mix(o1, o2, np.clip(ris(T, A), 0, 1) * .8), pai, 1)

def rama(base, direcao, m, mt, pai, seed=1, n=9, L=1., gordo=1.):
    rnd = random.Random(seed); d0 = Vector(direcao).normalized(); lado = d0.cross(Vector((0, 1, 0))).normalized(); fr = lado.cross(d0)
    fo = torno([(0, 0), (.035, .02), (.062, .07), (.05, .13), (0, .18)], m, n=12, sub=1, fn=lambda a, r, z: (r * (1 + .3 * math.cos(3 * a)), z)); 
    for i in range(n):
        a = 2 * math.pi * i / n + rnd.uniform(-.3, .3); ab = rnd.uniform(.15, .62); d = (d0 + lado * math.cos(a) * ab + fr * math.sin(a) * ab).normalized(); l = L * rnd.uniform(.75, 1.05); b = Vector(base)
        cai = Vector((d.x * .5, d.y * .5, -.18)) * l; P = [b + d * l * t + cai * t * t for t in (0, .25, .5, .75, 1)]; tubo([tuple(p) for p in P], .02, mt, pai=pai, raios=[1.3, 1.1, .9, .7, .4])
        for t in np.linspace(.28, 1, 9):
            p = b + d * l * t + cai * t * t; tg = (d * l + cai * 2 * t).normalized(); s = tg.cross(Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), .6))).normalized()
            for sg in ((-1, 1) if t < .99 else (0,)):
                v = (tg * .55 + s * sg * .85 + Vector((rnd.uniform(-.25, .25), rnd.uniform(-.25, .25), rnd.uniform(-.1, .3)))).normalized(); copia(fo, p, alinha(v, rnd.uniform(0, 6)), pai, tuple(k_ * 1.12 * L * gordo * (1.3 - .5 * t) for k_ in (1, .5, 1.05)))
    fo.hide_render = True; bpy.data.objects.remove(fo)

def alface(m, pai, at, rot=(0, 0, 0), esc=1.):
    """pé de alface: rosetas fechadas uma dentro da outra, borda crespa e macia, sem vãos"""
    e = vazio(at, rot, pai, esc); cl, md, bd = rgb("#E4F29A"), rgb("#8AD02C"), rgb("#56AE18"); nu, nv = 260, 26
    for k, (R0, h, ab, am, f1, sd, nl) in enumerate(((.84, .26, 1.5, .075, 12, 0., 5), (.72, .52, 1.7, .075, 10, 1.9, 4), (.55, .74, 1.9, .065, 8, 4.1, 3), (.36, .86, 2.0, .05, 6, 2.7, 3), (.17, .86, 2.0, .03, 4, .7, 2))):
        u = np.linspace(0, 1, nu + 1); u[-1] = 0; U, V = np.meshgrid(u, np.linspace(0, 1, nv + 1), indexing="ij"); a = 2 * math.pi * U; w = V ** 2.6; lob = 1 + .11 * np.sin(nl * a + sd) * V + .03 * np.sin(2 * nl * a + 2 * sd)
        on = am * (np.sin(f1 * a + .8 * np.sin(3 * a + sd)) + .6 * np.sin(math.floor(f1 * 1.7) * a + 2 * sd))
        r = (.03 + R0 * V ** .62 * lob) + w * on * .35; z = h * V ** ab + w * on * 1.1 + .07 * V * np.sin(nl * a + sd + 1) - .08 * V ** 8
        X = np.stack([r * np.cos(a), r * np.sin(a), z], -1); o = superficie(lambda u, v: (0, 0, 0), nu, nv, m, .035, sub=1, pai=e); o.data.vertices.foreach_set("co", X.astype(np.float32).ravel()); o.data.update()
        ner = np.abs(np.sin(nl * 2 * a + sd)) ** 24 * (1 - V ** 3) * .5; c = mix(mix(cl, md, degrau(.35, .85, V)), bd, degrau(.75, 1.05, V + 1.2 * on * w)); pinta(o, mix(c, cl, ner).reshape(-1, 3))

def tomate(at, r, rot, m, pai):
    g = vazio(at, rot, pai); torno([(0, -.82), (.35, -.8), (.7, -.62), (.94, -.28), (1, .08), (.93, .42), (.72, .68), (.42, .78), (.18, .74), (0, .68)], m, 80, pai=g, esc=r, sub=2, fn=lambda a, q, z: (q * (1 + .035 * math.cos(5 * a) * min(1, abs(z) + .3)), z))
    v = mat("#4FA01C", rough=.5, sss=.1)
    for i in range(5):
        a = 2 * math.pi * i / 5 + .3; P = [np.array((math.cos(a) * q, math.sin(a) * q, z)) * r for q, z in ((0, .76), (.22, .84), (.45, .84), (.68, .93))]; varre(P, lambda T, A: r * .11 * np.sin(np.clip(T * .9 + .12, 0, 1) * math.pi) ** .8 + .002, v, (0, 0, 1), 16, 12, pai=g, esp=(.35, 1))
    tubo([(0, 0, r * .72), (0, .01, r * .95), (r * .08, 0, r * 1.15)], r * .06, v, pai=g, raios=[1.2, .9, 1.2]); return g

def leite(at, rot, w, h, pai):
    g = vazio(at, rot, pai); br = mat("#FFF8EA", rough=.35, coat=.4, sss=.05); az = mat("#1E86E8", rough=.3, coat=.5); t = .5 * w; k = w / 2
    caixa(w, w, h, br, .035, (0, 0, h / 2), pai=g); hf = .42 * w
    caixa(w * 1.004, w * 1.004, h * .8, az, .035, (0, 0, h * .4), pai=g)
    malha([(-k, -k, h - .02), (k, -k, h - .02), (k, k, h - .02), (-k, k, h - .02), (-k, -.02, h + hf), (k, -.02, h + hf), (k, .02, h + hf), (-k, .02, h + hf)], [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], az, pai=g, chanfro=.03)
    caixa(w, .055, .17, br, .02, (0, 0, h + hf + .06), pai=g)
    n = math.degrees(math.atan2(hf, k)); c = vazio((0, -k * .5, h + hf * .5), (n, 0, 0), g); cp = mat("#FF4B33", rough=.3, coat=.5)
    torno([(0, 0), (.15, 0), (.15, .05), (.125, .06), (.125, .15), (.11, .175), (0, .175)], cp, 48, pai=c, esc=w / .75, sub=1, angulo=30); return g

def monta(cam):
    mira(cam, 16); g = vazio(rot=(0, 2, 0)); b = vazio(rot=(0, 0, 27), pai=g); W, D, H = 2.15, 1.35, 1.2
    kraft = mat("#F0C68E", rough=.85, cor2="#E2B076", mancha=1.6, contraste=.9, bump=.08, bump_esc=38, spec=.2)
    sacola(W, D, H, kraft, b); caixa(W * .9, D * .84, .1, mat("#7A4A1E", rough=.9), .04, (0, 0, H - .3), pai=b); c = vazio((0, 0, H), (0, 0, 0), g)
    pao = mat("#D98A35", rough=.45, coat=.2, coat_rough=.3, sss=.1, sss_cor=(1, .5, .2), bump=.35, bump_esc=14)
    baguete((-.46, .16, -.9), (-.98, .34, 1.50), .37, pao, c, cortes=5); baguete((-.02, .42, -.9), (-.18, .58, 1.80), .34, pao, c, cortes=5)
    leite((.40, .56, -.34), (0, 4, -22), .84, 1.36, c)
    # cacho de banana: o talo fica para cima e os corpos entram na sacola
    ban = mat("#FFD21F", rough=.36, coat=.3, coat_rough=.25, sss=.12, sss_cor=(1, .7, .1))
    for a in (-128, -72, -16):
        dx, dy = math.cos(R(a)), math.sin(R(a)); q = [(.02, 1.0), (.15, .98), (.34, .80), (.46, .45), (.45, .08), (.36, -.3)]; banana([(.62 + dx * r, .12 + dy * r, z) for r, z in q], .185, ban, c, (dx, dy, .4))
    tubo([(.62, .12, .90), (.62, .13, 1.05), (.65, .16, 1.20)], .085, mat("#A89A2A", rough=.5), pai=c, raios=[1.3, 1.0, .85]); esfera(.075, mat("#5A3A16", rough=.7), (.655, .165, 1.20), pai=c, esc=(1, 1, .5))
    # cenoura só com a cabeça para fora e tufo cheio
    cen = mat("#FF7A12", rough=.38, coat=.3, sss=.2, sss_cor=(1, .35, .1)); fv = mat("#4DB01F", rough=.45, sss=.15, sss_cor=(.5, 1, .2), cor2="#2F8A14", mancha=2.); tv = mat("#8CC63A", rough=.45)
    cenoura((1.27, .26, .92), (.80, .24, -.7), .27, cen, c); rama((1.26, .26, .89), (.30, .05, 1), fv, tv, c, 3, 8, .74, 2.0)
    alf = mat("#8FD12F", rough=.36, coat=.25, sss=.2, sss_cor=(.5, 1, .2), bump=.10, bump_esc=8); alface(alf, c, (-.56, -.36, -.08), (14, -8, 20), .96)
    tom = mat("#EE2A17", rough=.18, coat=.8, sss=.25, sss_cor=(1, .2, .1), cor2="#F2482B", mancha=2.)
    tomate((.03, -.47, .20), .40, (26, 8, 0), tom, c)

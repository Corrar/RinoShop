from kit import *
from scipy.interpolate import PchipInterpolator as P
from scipy.interpolate import CubicSpline
from scipy.spatial import cKDTree
from mathutils.bvhtree import BVHTree
# Sapato em coordenadas próprias: x 0 (calcanhar) a 3 (bico), +y lado que aparece, z 0 = onde o cabedal encontra a sola
ss = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
W = P([-.5, 0, .5, 1.1, 1.7, 2.15, 2.6, 3.4], [.49, .49, .49, .47, .56, .63, .62, .6])
H = P([-.6, 0, .3, .65, 1.0, 1.1, 1.45, 1.9, 2.3, 2.7, 3.2], [1.44, 1.4, 1.24, 1.13, 1.28, 1.34, 1.18, .93, .74, .62, .56])
yc = lambda x: .05 * np.sin((x - .4) * 1.3)
bico = lambda x: .24 * np.clip((x - 1.75) / 1.25, 0, 2) ** 2 + .05 * np.clip((.6 - x) / .6, 0, 2) ** 2   # curva da sola: bico e calcanhar sobem
def larg(x):
    c = np.clip(1 - (np.clip(.47 - x, 0, None) / .47) ** 2.1, 0, 1) ** (1 / 2.1); d = np.clip(1 - (np.clip(x - 2.25, 0, None) / .75) ** 2.2, 0, 1) ** (1 / 2.2); return W(x) * c * d
def contorno(n=480):
    t = np.linspace(0, math.pi, 1500); x = 1.5 - 1.5 * np.cos(t); w = larg(x); a = np.stack([x, yc(x) + w], 1); b = np.stack([x, yc(x) - w], 1)[::-1]; p = np.concatenate([a, b[1:]])
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; q = np.linspace(0, s[-1], n, endpoint=False); p = np.stack([np.interp(q, s, p[:, 0]), np.interp(q, s, p[:, 1])], 1)
    for _ in range(6): p = (np.roll(p, 1, 0) + 2 * p + np.roll(p, -1, 0)) / 4
    d = np.roll(p, -1, 0) - np.roll(p, 1, 0); d /= np.linalg.norm(d, axis=1, keepdims=True); return p, np.stack([-d[:, 1], d[:, 0]], 1)
C, CN = contorno(); NC = len(C)
def grade(p, material, pai, fecha=False):
    """malha de uma grade de pontos p[i, j]"""
    a, b = p.shape[:2]; I = range(a if fecha else a - 1)
    return malha(p.reshape(-1, 3), [(i * b + j, (i + 1) % a * b + j, (i + 1) % a * b + j + 1, i * b + j + 1) for i in I for j in range(b - 1)], material, pai=pai, angulo=180)
def monta(cam):
    mira(cam, 24, 0); g = vazio(rot=(0, -4, 0)); g = vazio(rot=(0, 0, 219), pai=g)
    creme = mat("#F6C994", rough=.6, sss=.08, sss_cor=(1, .6, .35), sheen=.15, bump=.35, bump_esc=42)
    coral = mat("#F8452C", rough=.38, coat=.25, coat_rough=.3, sss=.06, bump=.05, bump_esc=50)
    azul = mat("#1A62DC", rough=.42, coat=.2, coat_rough=.3, bump=.05, bump_esc=50)
    forro = mat("#1B57B8", rough=.75, sheen=.2, bump=.2, bump_esc=50)
    eva = mat("", rough=.4, sss=.08, sss_cor=(1, .7, .5), coat=.15, degrade=("#EDBE8E", "#FFF8EC"))
    cadarco = mat("#FFF6E6", rough=.5, sss=.06)
    gel = mat("#1F6FE0", rough=.28, coat=.4, sss=.15, sss_cor=(.2, .5, 1))
    linha = mat("#FFF3DF", rough=.5)
    # ---------- cabedal: volume único com a boca do pé cavada
    arv = cKDTree(C)
    def corpo(X, Y, Z):
        xs, ys = X[:, 0, 0], Y[0, :, 0]; A, B = np.meshgrid(xs, ys, indexing="ij"); d = arv.query(np.stack([A.ravel(), B.ravel()], 1))[0].reshape(A.shape); dentro = (np.abs(B - yc(A)) < larg(A)) & (A > 0) & (A < 3); d = np.where(dentro, d, -d)[:, :, None]
        z = Z - bico(X); tras = 1 - ss(.85, 1.6, X); k = .10 * tras; r = .52 - .3 * tras; m = 2.3 + 1.2 * tras
        e = np.clip(1 - (d - k * np.clip(z, 0, None)) / r, 0, 3); t = np.clip(z / (H(X) - .09 * (1 - ss(.95, 1.12, X))), 0, 3); F = ((e ** m + t ** m) ** (1 / m) - 1) * .5
        cav = np.maximum((np.sqrt(((X - .66) / .42) ** 2 + ((Y - yc(X)) / .285) ** 2) - 1) * .3, .35 - z); F = np.maximum(F, -cav); return np.maximum(F, -.15 - z)
    o = sdf(corpo, (-.02, -.72, -.2), (3.02, .75, 1.75), creme, n=190, blur=1.3, pai=g)
    vv = [v.co.copy() for v in o.data.vertices]; T = BVHTree.FromPolygons(vv, [tuple(f.vertices) for f in o.data.polygons])
    def bate(o_, d_): h = T.ray_cast(Vector(o_), Vector(d_).normalized()); return np.array(h[0]) if h[0] else None
    def perim(s, z):   # s: volta do contorno (0 calcanhar, .5 bico), z altura; bate de fora para dentro
        i = (s % 1) * NC; a, f = int(i) % NC, i % 1; b = (a + 1) % NC; p = C[a] * (1 - f) + C[b] * f; n = CN[a] * (1 - f) + CN[b] * f; Z = z + float(bico(np.clip(p[0], 0, 3)))
        return bate((p[0] + n[0] * .5, p[1] + n[1] * .5, Z), (-n[0], -n[1], 0))
    def lado(x, th):   # th: ângulo a partir do topo, em graus; bate de dentro para fora
        c = np.array([x, float(yc(x)), .3 + float(bico(x))]); d = (0, math.sin(R(th)), math.cos(R(th))); h = T.ray_cast(Vector(c + np.array(d) * 3), Vector([-q for q in d])); return np.array(h[0]) if h[0] else None
    def painel(f, nu, nv, material, h=.035, bu=1, bv=1, suav=2, fio=None):
        """retalho costurado: f(u, v) dá um ponto do cabedal; engorda para fora com a borda arredondada. bu/bv = 0 deixa a ponta reta"""
        e = np.array([0, .004, .012, .024, .04]); mid = lambda n, L: np.r_[e / L, np.linspace(.055 / L, 1 - .055 / L, n), 1 - e[::-1] / L]
        L1, L2 = 1.6, .5; U, V = mid(nu, L1), mid(nv, L2); Pp = [[f(u, v) for v in V] for u in U]; ok = next(p for l in Pp for p in l if p is not None)
        for i, l in enumerate(Pp):
            for j, p in enumerate(l):
                if p is None: l[j] = l[j - 1] if j and l[j - 1] is not None else (Pp[i - 1][j] if i else ok)
        Q = np.array(Pp)
        a, b = np.gradient(Q, axis=0), np.gradient(Q, axis=1); N = np.cross(a, b); N /= np.linalg.norm(N, axis=2, keepdims=True) + 1e-9
        for _ in range(suav): 
            M = np.pad(N, ((1, 1), (1, 1), (0, 0)), "edge"); N = (M[1:-1, 1:-1] * 2 + M[2:, 1:-1] + M[:-2, 1:-1] + M[1:-1, 2:] + M[1:-1, :-2]); N /= np.linalg.norm(N, axis=2, keepdims=True)
        if np.sum(N * (Q - np.array([1.4, 0, .3]))) < 0: N = -N
        pf = lambda t, L: np.sqrt(np.clip(1 - (1 - np.clip(np.minimum(t, 1 - t) * L / .04, 0, 1)) ** 2, 0, 1))
        k = np.outer(pf(U, L1) if bu else np.ones(len(U)), pf(V, L2) if bv else np.ones(len(V)))[:, :, None]; grade(Q + N * (h * k - .012), material, g)
        for ln in fio or ():   # costura: pontos pequenos ao longo de (u(t), v(t))
            for t in np.linspace(.03, .97, ln[1]):
                u, v = ln[0](t); i, j = min(np.searchsorted(U, u), len(U) - 1), min(np.searchsorted(V, v), len(V) - 1); p = f(u, v); u2, v2 = ln[0](t + .006); q = f(u2, v2)
                if p is None or q is None: continue
                d = Vector(q - p); 
                if d.length > 1e-6: copia(ponto, p + N[i, j] * (h - .008), alinha(d), g)
    ponto = esfera(.011, linha, n=10, esc=1); ponto.data.transform(Matrix.Diagonal((1, 1, 2.1, 1)))
    # biqueira que abraça o bico, contraforte do calcanhar, sela azul do lado, ilhoses em U
    painel(lambda u, v: perim(.335 + .33 * u, .02 + v * (.30 + .16 * math.sin(math.pi * u) ** 2 - .16 * (abs(2 * u - 1)) ** 4)), 70, 8, coral, fio=[(lambda t: (t, .86), 70)])
    painel(lambda u, v: perim(-.145 + .29 * u, .02 + v * (.36 + .52 * math.sin(math.pi * u) ** 1.6)), 60, 12, coral, fio=[(lambda t: (.44 + .56 * t, .9), 36)])
    for L in (1, -1):
        painel(lambda u, v: lado(1.02 + .3 * (1 - v) * 0 + (.62 - .08 * v) * u + .42 * v ** 1.4 - .18 * math.sin(math.pi * v), L * (56 + 62 * v)), 16, 20, azul, h=.03, fio=[(lambda t: (.07, t), 26), (lambda t: (.93, t), 26)] if L > 0 else None)
    def ilhos(u, v):
        t = 2 * u - 1; s = abs(t); L = 1 if t > 0 else -1; q = v - .5
        if s > .3: k = (s - .3) / .7; return lado(1.98 - .93 * k, L * (38 + 4 * k + q * 34))
        a = t / .3 * math.pi / 2; r = 38 + q * 34; return lado(1.98 + (.2 + q * .24) * math.cos(a), r * math.sin(a))
    painel(ilhos, 90, 10, coral, h=.04, fio=[(lambda t: (.36 + .64 * t, .88), 58)])
    # ---------- língua
    def lingua(u, v):
        x = 2.18 - 1.05 * min(u / .72, 1); q = (v - .5) * 2; t = max(0, (u - .72) / .28) * (1 - .42 * abs(q) ** 2.8); aba = 1 - .10 * t; y = float(yc(x)) + q * (.2 + .10 * min(u / .72, 1)) * aba
        p = bate((max(x, 1.13), y * .8, 3), (0, 0, -1)); z = p[2] if p is not None else 1.4
        return np.array([x - .13 * math.sin(t * 2.0) + .07 * t ** 2.2 - .04 * q * q * t, y, z + .50 * t - .04 * t ** 3])
    Q = np.array([[lingua(u, v) for v in np.linspace(0, 1, 21)] for u in np.linspace(0, 1, 64)]); Q = gaussian_filter(Q, (2, 1, 0), mode="nearest"); Q[:, :, 2] -= (.105 * (1 - ss(.05, .22, np.linspace(0, 1, 64))))[:, None]
    l = grade(Q + [0, 0, .03], azul, g); s = l.modifiers.new("e", "SOLIDIFY"); s.thickness = .085; s.offset = 0; s = l.modifiers.new("s", "SUBSURF"); s.levels = s.render_levels = 2
    # ---------- gola acolchoada e forro
    def gola(a, dz=0., k=1.): x = .66 + .5 * k * math.cos(a); return (x, float(yc(x)) + .345 * k * math.sin(a), float(H(np.clip(x, 0, 1.2))) - .02 + dz + float(bico(x)))
    AA = np.linspace(.42, 2 * math.pi - .42, 90); S = np.linspace(0, 2 * math.pi, 24, endpoint=False); Gg = []
    for a in AA:
        c = np.array(gola(a)); n = np.array([math.cos(a) * .345, math.sin(a) * .5, 0]); n /= np.linalg.norm(n); e = min(1, (min(a - .42, 2 * math.pi - .42 - a) / .25)) ** .5
        Gg.append([c + n * (.056 * math.cos(q) * (.3 + .7 * e) - .015 + .02 * math.sin(q) * -1) + np.array([0, 0, .095 * math.sin(q) * (.3 + .7 * e) - .055]) for q in S])
    grade(np.swapaxes(np.array(Gg), 0, 1), azul, g, True)
    grade(np.array([[gola(a, dz, k) for dz, k in ((.03, .98), (-.05, .84), (-.2, .74), (-.45, .7), (-.7, .68), (-.75, .1))] for a in np.linspace(0, 2 * math.pi, 60, endpoint=False)]), forro, g, True)
    # ---------- sola: entressola esculpida + solado
    def anel(perfil, material):
        cx = np.clip(C[:, 0], .3, 2.6); esp = np.stack([cx, yc(cx)], 1); L = []
        for f in perfil:
            off, z = f(C[:, 0], np.arange(NC) / NC); xy = C + CN * np.asarray(off * np.ones(NC))[:, None]
            if np.all(np.asarray(off) < -.3): xy = esp
            L.append(np.column_stack([xy, z * np.ones(NC) + bico(np.clip(C[:, 0], 0, 3))]))
        grade(np.stack(L, 1), material, g, True)
    zb = lambda x: -.19 - .13 * (1 - ss(.7, 2.2, x)); zt = lambda x: .10 + .05 * (1 - ss(.2, 1.0, x)) + .06 * ss(2.4, 3, x)
    def ent(t):
        def f(x, s):
            a = math.pi * (t - .5); bor = max(0, 1 - (min(t, 1 - t) / .1)); z = zt(x) * t + zb(x) * (1 - t); onda = .5 + .16 * np.sin(x * 3.2 + .4); gr = np.exp(-((t - onda) / .035) ** 2) + .8 * np.exp(-((t - onda + .24) / .035) ** 2)
            return .085 + .05 * math.cos(a) - .06 * bor ** 2.5 + .05 * (1 - t) * (1 - ss(0, .8, x)) - .028 * gr, z
        return f
    anel([lambda x, s: (-.4, zt(x) - .01), lambda x, s: (-.05, zt(x) - .005)] + [ent(t) for t in np.linspace(1, 0, 48)] + [lambda x, s: (-.4, zb(x))], eva)
    den = lambda s: ss(-.25, .25, np.sin(2 * math.pi * 34 * s))
    anel([lambda x, s: (-.4, zb(x) + .03), lambda x, s: (.02, zb(x) + .055), lambda x, s: (.1 + .04 * (1 - ss(0, .8, x)), zb(x) + .05), lambda x, s: (.125 + .04 * (1 - ss(0, .8, x)), zb(x) + .02),
          lambda x, s: (.125 + .04 * (1 - ss(0, .8, x)) - .05 * (1 - den(s)), zb(x) - .03), lambda x, s: (.11 + .04 * (1 - ss(0, .8, x)) - .05 * (1 - den(s)), zb(x) - .1 + .03 * (1 - den(s))), lambda x, s: (.06 - .03 * (1 - den(s)), zb(x) - .12 + .05 * (1 - den(s))), lambda x, s: (-.4, zb(x) - .1)], coral)
    # peça azul encaixada na entressola, no calcanhar
    U, V = np.linspace(0, 1, 70), np.linspace(0, 1, 22); Q = np.zeros((70, 22, 3))
    for i, u in enumerate(U):
        s = -.2 + .4 * u; k = int(round((s % 1) * NC)) % NC; x = C[k, 0]; ab = 1 - abs(2 * u - 1) ** 2.4
        for j, v in enumerate(V):
            t = .46 + (v - .5) * .5 * max(ab, .02) ** .6 + .05 * (1 - ab); of, z = ent(t)(np.array([x]), 0); b = 1 - max(abs(2 * v - 1), abs(2 * u - 1)) ** 6; of = float(of[0]) - .012 + .042 * b; Q[i, j] = (C[k, 0] + CN[k, 0] * of, C[k, 1] + CN[k, 1] * of, float(np.ravel(z)[0]) + float(bico(np.clip(x, 0, 3))))
    grade(gaussian_filter(Q, (1.5, 1.6, 0), mode="nearest"), gel, g)
    # furinhos de ventilação na frente
    furo = torno([(0, .012), (.012, .012), (.02, .004), (.022, 0)], mat("#C98F5E", rough=.8), n=16, sub=0)
    for a in range(4):
        for b in range(-2 - (a % 2 == 0), 3 + (a % 2 == 0) - 0):
            x, th = 2.36 + .085 * a, (b + (.5 if a % 2 else 0)) * 10; p, p1, p2 = lado(x, th), lado(x + .03, th), lado(x, th + 3)
            if p is not None and p1 is not None and p2 is not None: n = Vector(np.cross(p1 - p, p2 - p)); n = n if n.z > 0 else -n; copia(furo, p - np.array(n.normalized()) * .004, alinha(n), g)
    bpy.data.objects.remove(furo)
    # ---------- cadarço chato trançado
    def topoz(x, y): p = bate((x, y, 3), (0, 0, -1)); return p[2] if p is not None else 1.4
    def fita(pts, ups, w, h, n=90, ponta=1.):
        """cadarço: varre uma seção achatada; ups = para onde a face larga olha em cada ponto; trança em relevo"""
        pts, ups = np.array(pts, float), np.array(ups, float); t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]; q = np.linspace(0, t[-1], n); c = CubicSpline(t, pts); p = c(q); d = c(q, 1); d /= np.linalg.norm(d, axis=1, keepdims=True)
        u = CubicSpline(t, ups)(q); u -= d * np.sum(u * d, 1, keepdims=True); u /= np.linalg.norm(u, axis=1, keepdims=True); b = np.cross(d, u); M = 20; a = np.linspace(0, 2 * np.pi, M, endpoint=False); ca, sa = np.cos(a), np.sin(a); X = np.sign(ca) * np.abs(ca) ** .8 * w; Y = np.sign(sa) * np.abs(sa) ** .8 * h
        tr = 1 + .05 * np.sin(q[:, None] * 95 + np.abs(X[None]) / w * 5.5); fe = np.sqrt(np.clip(1 - np.clip(1 - np.minimum(q, t[-1] - q) / .03, 0, 1) ** 2, .02, 1))[:, None]
        G = p[:, None] + b[:, None] * (X[None] * fe)[:, :, None] + u[:, None] * (Y[None] * tr * fe)[:, :, None]; grade(np.swapaxes(G, 0, 1), cadarco, g, True)
    XS = [1.93, 1.735, 1.54, 1.345, 1.15]; an = 37; aro = torno([(.034, 0), (.05, .02), (.066, .012), (.07, 0)], azul, n=28, sub=1)
    for x in XS:
        P0, U0 = [], []
        for t in np.linspace(-1, 1, 9):
            p = lado(x + .02 * t, an * t); r = np.array([0, math.sin(R(an * t)) * .9, math.cos(R(an * t))]); e = abs(t) ** 6; P0.append(p + r * (.112 * (1 - e) + .02 * e)); U0.append(r)
        fita(P0, U0, .068, .036)
        for L in (1, -1): p = lado(x + .02 * L, an * L); r = Vector((0, math.sin(R(an * L)), math.cos(R(an * L)))); copia(aro, p + np.array(r) * .02, alinha(r), g)
    bpy.data.objects.remove(aro)
    kx = 1.27; no = np.array([kx, float(yc(kx)) + .03, topoz(kx, .05) + .17]); a = np.array([-.42, .90, 0]); a /= np.linalg.norm(a); fr = np.array([.62, .52, .0]); up = np.array([.30, .22, .92]); up /= np.linalg.norm(up)
    for L in (1, -1):
        P0, U0 = [], []
        for t in np.linspace(0, 2 * math.pi, 15):   # alça em gota, deitada para fora
            k = .5 - .5 * math.cos(t); P0.append(no + a * L * .66 * k ** .85 + up * .21 * math.sin(t) * math.sin(t / 2) ** .5 + np.array([0, 0, .10 * math.sin(math.pi * k * .5) - .20 * k * k]) + fr * .05 * k); U0.append(-a * L * math.cos(t) * .9 + up * math.sin(t) + a * L * .001 if 0 < t < 6.28 else up * (1 if t == 0 else -1))
        fita(P0, U0, .058, .046, 120)
        q = lambda x, y, z: no + fr * x + a * L * y + np.array([0, 0, z]); pp = [q(0, 0, 0), q(.14, .08, .0), q(.30, .19, -.09), q(.42, .27, -.25), q(.47, .31, -.42)]
        fita(pp, [(0, 0, 1), (.2, .1, 1), (.5, .3, .8), (.8, .5, .4), (.9, .5, .2)], .052, .042); tubo([tuple(pp[-1] - (pp[-1] - pp[-2]) * .12), tuple(pp[-1] + (pp[-1] - pp[-2]) * .55)], .056, coral, pai=g)
    esfera(.105, cadarco, tuple(no), pai=g, esc=(1.0, 1.1, .85))
    bpy.data.objects.remove(ponto)

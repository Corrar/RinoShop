from kit import *
def mat_cor(rough=.4, coat=.3, coat_rough=.2, sss=.1, sss_cor=(1, .5, .2), bump=0., bump_esc=20.):
    """material que usa a cor pintada em cada vértice (atributo 'cor')"""
    m = mat("#ffffff", rough, coat, coat_rough, sss, sss_cor, bump=bump, bump_esc=bump_esc); T = m.node_tree; a = T.nodes.new("ShaderNodeAttribute"); a.attribute_name = "cor"; T.links.new(a.outputs["Color"], T.nodes["Principled BSDF"].inputs["Base Color"]); return m
def pinta(o, C):
    a = o.data.color_attributes.new("cor", "FLOAT_COLOR", "POINT"); C = np.concatenate([C, np.ones((len(C), 1))], 1).astype(np.float32); a.data.foreach_set("color", C.ravel())
def mistura(a, b, t): return a + (b - a) * t[..., None]
def L3(h): return np.array(lin(h)[:3])
def suave(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def croissant(pai, at, rot, esc=1.):
    nu, nv = 640, 200; rg = np.random.default_rng(4); s = np.linspace(-1, 1, nu)[:, None] * np.ones((1, nv)); th = np.linspace(0, 2 * np.pi, nv, endpoint=False)[None, :] * np.ones((nu, 1))
    def ru(a, b, k):
        q = gaussian_filter(rg.standard_normal((nu, nv)), (a, b), mode=("nearest", "wrap")); return q / q.std() * k
    # voltas da massa: bordas inclinadas e irregulares, do meio para as pontas
    A = np.abs(s); L = s >= 0; bx = np.cos(th - 1.15); B = [.19, .43, .64, .81, .935]; e = np.array([-.19] + B + [1.2]); Aw = A + .085 * bx * (1 - A) ** .4 + ru(30, 14, .008) + np.where(L, .012, -.012) * np.sin(3 * th)
    k = np.clip(np.searchsorted(e, Aw.ravel(), side="right").reshape(A.shape) - 1, 0, len(e) - 2); u = np.clip((Aw - e[k]) / (e[k + 1] - e[k]), 0, 1)
    u = np.where(k == 0, .35 + .65 * np.abs(Aw) / .19, u)
    # cada volta sobe estufada e termina em três folhas finas em degrau
    q = np.clip((u - .56 - .07 * np.sin(3 * th + 2.1 * k) - .06 * np.sin(1.7 * k + 1)) / (.44 - .07 * np.sin(3 * th + 2.1 * k) - .06 * np.sin(1.7 * k + 1)), 0, 1) * 2; fl = np.floor(np.minimum(q, 1.999)); fr = q - fl; deg = (fl + suave(.45, 1, fr)) / 2
    alt = np.where(k == 0, 1, np.clip(u / .22, 0, 1) ** .55) * (1 - deg); bojo = np.sin(np.pi * np.clip(u, 0, 1) * .85 + .3)
    env = .53 * (1 - A ** 1.55) ** .8 + .10 * (1 - A ** 7) ** .5; amp = .135 * (1 - .3 * A) * (1 - .92 * suave(-.2, .7, -np.cos(th))) * (1 - .5 * suave(.3, 1, -np.sin(th)))
    r = env * (1 + amp * 1.55 * alt + .055 * bojo) + ru(4, 18, .0022) + ru(7, 12, .0030) + ru(18, 14, .008)
    r = r * (1 - .1 * suave(.2, 1, -np.sin(th)))
    ph = np.sign(s) * (R(70) * A + R(26) * A ** 3); c = np.stack([1.06 * np.sin(ph), 1.06 * np.cos(ph) - .6, 0 * ph], -1); n = np.stack([np.sin(ph), np.cos(ph), 0 * ph], -1)
    P = c + (r * np.cos(th))[..., None] * n * .96; P[..., 2] += r * np.sin(th)
    # cor: dourado, topo mais assado, folhas claras nas bordas
    ouro, assado, fundo, claro, creme = map(L3, ("#DD8D30", "#9E470D", "#6E2C08", "#F3BC66", "#FFE2A6"))
    C = mistura(np.broadcast_to(ouro, P.shape), assado, np.clip(suave(.08, .5, u) * .85 * (.6 + .4 * np.sin(th)) + ru(14, 9, .13), 0, 1)); C = mistura(C, L3("#F4B65A"), np.clip(suave(.25, -.9, np.sin(th)) * .75, 0, 1))
    ris = np.exp(-((fr - .84) / .15) ** 2) * (q > .02) * (.62 + .38 * np.sin(2 * th + 1.3 * k)); C = mistura(C, creme, np.clip(ris * .8, 0, 1)); C = mistura(C, claro, np.clip(.5 * suave(.6, .75, u) * (1 - ris), 0, 1)); C = mistura(C, fundo, np.clip(.55 * np.exp(-(u / .07) ** 2) * (k > 0), 0, 1))
    topo = suave(-.35, .7, np.sin(th)); C = mistura(C, fundo, np.clip((ru(3, 16, .22) + ru(9, 9, .20) - .02) * (1 - .8 * ris) * topo, 0, .6)); C = mistura(C, claro, np.clip(ru(2.2, 12, .16) - .06, 0, .4) * (1 - ris)); C = mistura(C, assado, suave(.86, 1, A) * .6)
    I = np.arange(nu * nv).reshape(nu, nv); J = np.roll(I, -1, 1); F = np.stack([I[:-1], J[:-1], J[1:], I[1:]], -1).reshape(-1, 4).tolist() + [I[0].tolist(), I[-1].tolist()]
    o = malha(P.reshape(-1, 3), F, mat_cor(.38, .32, .24, .1, bump=.22, bump_esc=16), at, rot, pai, esc, 180); pinta(o, C.reshape(-1, 3)); return o
def cafe(raio, z, pai):
    """café cremoso com coração de leite"""
    na, nr = 220, 130; V = [(0, 0, z)]; F = []; 
    for j in range(1, nr + 1):
        q = j / nr
        for i in range(na): a = 2 * math.pi * i / na; V.append((raio * q * math.cos(a), raio * q * math.sin(a), z + .035 * q ** 14 + .012 * (1 - q)))
    for i in range(na):
        F.append((0, 1 + i, 1 + (i + 1) % na))
        for j in range(nr - 1): b = 1 + j * na; F.append((b + i, b + na + i, b + na + (i + 1) % na, b + (i + 1) % na))
    V = np.array(V); x, y = V[:, 0] / raio, V[:, 1] / raio; rr = np.hypot(x, y)
    C = mistura(np.broadcast_to(L3("#9A5320"), V.shape), L3("#C98642"), suave(.45, .97, rr)); C = mistura(C, L3("#6E3410"), .5 * suave(.93, 1, rr))
    from scipy.spatial import cKDTree
    from skimage.measure import points_in_poly
    w = np.linspace(0, 2 * np.pi, 500); H = np.stack([16 * np.sin(w) ** 3, 13 * np.cos(w) - 5 * np.cos(2 * w) - 2 * np.cos(3 * w) - np.cos(4 * w) + 2.5], 1) * (.034, .043); Q = np.stack([x * 1.06, (y - .05) * 1.06], 1); d = cKDTree(H).query(Q)[0] * np.where(points_in_poly(Q, H), -1, 1); leite = L3("#FFF3DC")
    C = mistura(C, leite, .75 * np.exp(-((rr - .84 - .012 * np.sin(5 * np.arctan2(y, x))) / .022) ** 2)); C = mistura(C, L3("#8A4516"), .55 * np.exp(-(d / .10) ** 2)); C = mistura(C, leite, 1 - suave(-.02, .02, d))
    o = malha(V, F, mat_cor(.3, .35, .12, .1), pai=pai, angulo=180); pinta(o, C); return o
def monta(cam):
    mira(cam, 30); g = vazio()
    x = vazio((.42, .62, 0), (0, 0, 0), g, (1.06, 1.06, 1.2)); coral = mat("#F5382A", rough=.22, coat=1, coat_rough=.035, sss=.05); dentro = mat("#FFF4E4", rough=.22, coat=.6, sss=.1)
    torno([(0, .05), (.5, .05), (.53, 0), (.62, .0), (.72, .05), (.83, .2), (.89, .45), (.91, .8), (.92, 1.25), (.935, 1.34), (.935, 1.39), (.915, 1.425), (.89, 1.435)], coral, pai=x, sub=2, angulo=180)
    torno([(.89, 1.435), (.86, 1.436), (.825, 1.425), (.80, 1.39), (.795, 1.3), (.79, .8), (0, .7)], dentro, pai=x, sub=2, angulo=180); cafe(.80, 1.2, x)
    e = vazio((0, 0, 0), (0, 0, -28), x); tubo([(.80, 0, 1.12), (1.0, 0, 1.17), (1.28, 0, 1.12), (1.38, 0, .82), (1.26, 0, .48), (1.02, 0, .34), (.8, 0, .34)], .115, coral, pai=e, raios=[1.25, 1.1, .95, .95, .95, 1.1, 1.25], esc=(1, 1, 1))
    o = croissant(g, (-.22, -1.40, .66), (20, 0, 11), 1.17); bpy.context.view_layer.update()
    a = np.array([v.co for v in o.data.vertices]); M = np.array(o.matrix_world); o.location.z -= (a @ M[:3, :3].T + M[:3, 3])[:, 2].min()   # pousa no mesmo chão da caneca

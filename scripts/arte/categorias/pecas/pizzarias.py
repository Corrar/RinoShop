from kit import *

def pinta(o, m, fn):
    me = o.data; n = len(me.vertices); a = np.empty(n * 3, np.float32); me.vertices.foreach_get("co", a); a = a.reshape(-1, 3)
    q = np.empty(n * 3, np.float32); me.vertices.foreach_get("normal", q); c = np.ones((n, 4), np.float32); c[:, :3] = np.clip(fn(a[:, 0], a[:, 1], a[:, 2], q.reshape(-1, 3)), 0, 1)
    t = me.color_attributes.new("Cor", "FLOAT_COLOR", "POINT"); t.data.foreach_set("color", c.ravel())
    T = m.node_tree; t = T.nodes.get("Cor") or T.nodes.new("ShaderNodeVertexColor"); t.name = "Cor"; t.layer_name = "Cor"; T.links.new(t.outputs[0], T.nodes["Principled BSDF"].inputs["Base Color"]); return o
def cor(h): return np.array(lin(h)[:3])
def mistura(a, b, t): t = np.clip(t, 0, 1)[:, None]; return a * (1 - t) + b * t
def passo(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def ruido(x, y, z, e): return np.array([noise.noise(Vector((a * e, b * e, c * e))) for a, b, c in zip(x, y, z)])
def smax(a, b, k): return -smin(-a, -b, k)

# fatia: ponta em (0, 0), borda no arco de raio L (para +Y); meio ângulo A
L, A = 2.25, R(29)
def cunha(X, Y):
    """distância aproximada às duas laterais (negativo = dentro)"""
    return np.abs(X) * math.cos(A) - Y * math.sin(A)

def monta(cam):
    mira(cam, 40); g = vazio(rot=(0, 0, 0)); f = vazio(rot=(16, 0, -27), pai=g); rnd = random.Random(4)
    # massa + borda gordinha com bolhas
    bolhas = [(rnd.uniform(-A, A) * .95, rnd.uniform(-.2, .1), rnd.uniform(.1, .19)) for _ in range(15)]
    s1, c1 = math.sin(A), math.cos(A); poros = []
    while len(poros) < 26:
        u, z, q = rnd.uniform(-.26, .24), rnd.uniform(.02, .5), rnd.uniform(.022, .05)
        if math.hypot(u, z - .27) < .235 and all(math.hypot(u - a, z - b) > q + e + .008 for a, b, e in poros): poros.append((u, z, q))
    mm = mat("#E9A24A", rough=.55, coat=.12, coat_rough=.35, sss=.14, sss_cor=(1, .5, .2), bump=.4, bump_esc=9)
    def massa(X, Y, Z):
        r = np.hypot(X, Y); a = np.arctan2(X, Y); lado = cunha(X, Y); lado = smax(lado, -Y - 0, .12)
        base = smax(smax(np.abs(Z - .07) - .16, lado, .1), r - L, .05)
        ond = .016 * np.sin(9 * a + 1) + .012 * np.sin(17 * a); tor = np.hypot((r - L + .02 - ond * .6) * .95, Z - .26 - ond) - (.3 + .018 * np.sin(13 * a + 2))
        for b, dr, rr in bolhas: tor = smin(tor, np.sqrt((X - (L + dr) * math.sin(b)) ** 2 + (Y - (L + dr) * math.cos(b)) ** 2 + (Z - .47 + abs(dr + .03) * .5) ** 2) - rr, .05)
        tor = smax(tor, lado, .13); 
        d = smin(base, tor, .1)
        for u, z, q in poros: d = smax(d, q - np.sqrt((X - (L + u) * s1) ** 2 + (Y - (L + u) * c1) ** 2 + (Z - z) ** 2), .02)
        return d
    o = sdf(massa, (-1.45, -.1, -.15), (1.45, 2.8, .85), mm, n=200, pai=f, blur=1.)
    def cm(x, y, z, n):
        r = np.hypot(x, y); q = ruido(x, y, z, 4) + .5 * ruido(x, y, z, 9); c = mistura(cor("#F6C67A"), cor("#E8962F"), passo(.1, .5, z)); c = mistura(c, cor("#B95E17"), passo(.45, .72, z + .3 * q)); 
        bl = np.max([np.exp(-(((x - (L + dr) * math.sin(b)) ** 2 + (y - (L + dr) * math.cos(b)) ** 2) / (rr * .62) ** 2)) for b, dr, rr in bolhas[::2]], 0); c = mistura(c, cor("#7A3410"), passo(.35, .95, bl + .7 * q) * passo(.42, .54, z) * .85)
        corte = passo(-.05, -.0, cunha(x, y)) * passo(2.0, 2.15, r); return mistura(c, cor("#FFE3AC"), corte * .9)
    pinta(o, mm, cm)
    # molho aparecendo por baixo do queijo
    ml = mat("#C9240F", rough=.2, coat=.6, sss=.2)
    sdf(lambda X, Y, Z: smax(smax(np.abs(Z - .225) - .035, cunha(X, Y) + .015, .04), np.hypot(X, Y) - 2.02, .04), (-1.1, -.1, .1), (1.25, 2.2, .34), ml, n=130, pai=f)
    # queijo: manta que derrete e escorre pelas laterais e pela ponta
    qj = mat("#FFC23A", rough=.24, coat=.55, coat_rough=.1, sss=.3, sss_cor=(1, .55, .12), bump=.06, bump_esc=6)
    s, c = math.sin(A), math.cos(A)
    esq = [(.62, .3, .085), (1.5, .52, .115)]; dire = [(.95, .62, .1), (1.62, .2, .07)]
    def queijo(X, Y, Z):
        r = np.hypot(X, Y); d = smax(smax(np.abs(Z - .29 - .02 * np.sin(5 * X + 1) * np.sin(4 * Y)) - .055, cunha(X, Y) + .0, .09), r - 2.02 - .03 * np.sin(14 * np.arctan2(X, Y)), .22)
        for lado, gs in ((-1, esq), (1, dire)):
            for t, comp, gr in gs:
                px, py = lado * (t * s + .03 * c), t * c - .03 * s; z0, z1 = .27, .27 - comp; h = np.clip((Z - z1) / (z0 - z1), 0, 1); rr = gr * (.66 + .3 * (1 - h) ** 3 * (comp / .5) + .95 * h ** 2.5)
                d = smin(d, np.sqrt((X - px) ** 2 + (Y - py) ** 2 + (Z - np.clip(Z, z1, z0)) ** 2) - rr, .12)
        h = np.clip((.27 - Z) / .5, 0, 1); gt = np.sqrt(X ** 2 + (Y + .01) ** 2 + (Z - np.clip(Z, -.13, .27)) ** 2) - (.075 + .03 * h ** 3 + .09 * (1 - h) ** 2); return smin(d, gt, .14)
    o = sdf(queijo, (-1.35, -.3, -.6), (1.35, 2.25, .5), qj, n=200, pai=f, blur=1.)
    def cq(x, y, z, n): q = ruido(x, y, z, 3.2) + .4 * ruido(x, y, z, 8); return mistura(mistura(cor("#FFBE2E"), cor("#FFD768"), passo(.05, .4, q)), cor("#EC7E16"), passo(.12, .5, -q) * .85 * (z > .2))
    pinta(o, qj, cq)
    # pepperoni: disco com a borda curvada e brilho de óleo
    pp = mat("#C4281A", rough=.55, coat=.18, coat_rough=.3, spec=.35, sss=.08, sss_cor=(1, .2, .1), bump=.4, bump_esc=22)
    def cp(x, y, z, n):
        r = np.hypot(x, y); q = ruido(x + z, y, z, 30); w = ruido(x, y, z + 3, 5); c = mistura(cor("#D13A22"), cor("#B3241A"), passo(-.2, .4, w)); c = mistura(c, cor("#F0957A"), passo(.27, .4, q) * .6 * (r < .345))
        return mistura(c, cor("#8E1B0E"), passo(.325, .36, r) * .8)
    for x, y, e, rx, ry in ((.0, .6, .88, 0, 0), (-.36, 1.17, 1., 0, 1), (.4, 1.2, 1., 0, -1), (.44, 1.72, .7, 3, -1), (-.44, 1.72, .72, 3, 1)):
        k = rnd.uniform(0, 6); alt = lambda r: .045 * max(0, (r - .2) / .16) ** 1.7; rs = [.0125 * i for i in range(1, 29)]
        per = [(0, 0)] + [(r, alt(r)) for r in rs] + [(.362, alt(.35) + .012), (.363, alt(.35) + .045), (.35, alt(.35) + .06)] + [(r, alt(r) + .06) for r in rs[-2::-1]] + [(0, .06)]
        pinta(torno(per, pp, n=110, at=(x, y, .35 + .13 * (y > 1.5)), rot=(rx, ry, rnd.uniform(0, 360)), pai=f, esc=e, sub=1, fn=lambda a, r, z: (r * (1 + .02 * math.sin(3 * a + k)), z * (1 + .22 * math.sin(2 * a + k) * min(1, r / .3)))), pp, cp)
    # manjericão
    mj = mat("#2F8F1A", rough=.42, coat=.2, coat_rough=.25, sss=.25, sss_cor=(.4, 1, .15), cor2="#1F6A10", mancha=3)
    def folha(u, v):
        t = u; w = .2 * math.sin(math.pi * t ** .8) ** .8 * (1 - .15 * t) + .004; q = 2 * v - 1; return (q * w, .72 * t, .1 * math.sin(math.pi * t) + .1 * q * q * (1 - t) + .035 * abs(q) ** .5 - .012 * math.cos(22 * t + 0) * abs(q))
    for x, y, rz, e in ((-.03, 1.5, 58, .84), (.01, 1.5, -64, .84), (-.01, 1.46, 176, .6)): poe(superficie(folha, 30, 12, mj, .02), (x, y, .64), (10, 0, rz), f, e)

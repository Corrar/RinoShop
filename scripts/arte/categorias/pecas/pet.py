from kit import *
def el(X, Y, Z, c, r):
    x, y, z = X - c[0], Y - c[1], Z - c[2]; a = np.sqrt((x / r[0]) ** 2 + (y / r[1]) ** 2 + (z / r[2]) ** 2); b = np.sqrt((x / r[0] ** 2) ** 2 + (y / r[1] ** 2) ** 2 + (z / r[2] ** 2) ** 2) + 1e-6; return a * (a - 1) / b
def cone(X, Y, Z, a, b, r1, r2):
    a, b = np.array(a, float), np.array(b, float); d = b - a; t = np.clip(((X - a[0]) * d[0] + (Y - a[1]) * d[1] + (Z - a[2]) * d[2]) / d.dot(d), 0, 1)
    return np.sqrt((X - a[0] - t * d[0]) ** 2 + (Y - a[1] - t * d[1]) ** 2 + (Z - a[2] - t * d[2]) ** 2) - r1 - (r2 - r1) * t
def cordao(X, Y, Z, pts, raios, n=24):
    """cone ao longo de uma curva suave: sem quina no contorno"""
    P = [np.array(p, float) for p in pts]; P = [2 * P[0] - P[1]] + P + [2 * P[-1] - P[-2]]; Q = []
    for k in range(n + 1):
        t = min(k / n, .9999) * (len(P) - 3); i = int(t); t -= i; a, b, c, d = P[i:i + 4]; Q.append((.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3), float(np.interp(k / n, np.linspace(0, 1, len(raios)), raios))))
    f = None
    for (a, ra), (b, rb) in zip(Q, Q[1:]): g = cone(X, Y, Z, a, b, ra, rb); f = g if f is None else np.minimum(f, g)
    return f
def suave(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def cabeca(X, Y, Z):
    A = np.abs(X); f = el(A, Y, Z, (0, 0, .08), (1.02, .9, .9)); f = smin(f, el(A, Y, Z, (.4, -.3, -.34), (.52, .5, .44)), .35)
    m = smin(el(A, Y, Z, (.17, -.92, -.3), (.31, .32, .26)), el(A, Y, Z, (0, -.8, -.44), (.34, .33, .27)), .1)
    return smin(f, m, .16)
def orelha(X, Y, Z):
    """orelha macia: nasce no alto da cabeça, dobra e cai para a frente"""
    A = np.abs(X); k = 1.75; q = (Y + .1 + .34 * (.75 - Z)) * k
    return cordao(A, q, Z, [(.5, 0, .66), (.88, 0, .6), (1.13, 0, .3), (1.19, 0, -.02), (1.13, 0, -.34)], [.16, .25, .29, .33, .35]) / 1.35
def cab_orelhas(X, Y, Z): return smin(cabeca(X, Y, Z), orelha(X, Y, Z), .02 + .2 * suave(Z, .35, .8))
def corpo(X, Y, Z):
    """peito cheio, patas da frente que afinam, coxas sentadas dos lados e pés de trás"""
    A = np.abs(X); f = smin(el(X, Y, Z, (0, .2, -1.36), (.8, .7, .72)), el(X, Y, Z, (0, -.16, -1.12), (.58, .5, .5)), .2)
    f = smin(f, cone(A, Y, Z, (.36, -.36, -1.2), (.35, -.56, -1.78), .27, .19), .13); f = smin(f, el(A, Y, Z, (.35, -.7, -1.86), (.26, .34, .19)), .07)
    f = smin(f, el(A, Y, Z, (.74, .06, -1.62), (.36, .56, .42)), .06); return smin(f, el(A, Y, Z, (.84, -.46, -1.89), (.23, .36, .165)), .05)
def rabo(X, Y, Z):
    return cordao(X, Y, Z, [(.55, .72, -1.62), (1.0, .72, -1.5), (1.28, .68, -1.16), (1.3, .64, -.86), (1.2, .62, -.62)], [.17, .19, .19, .16, .06])
def poe_em(f, x, z, y=-2.2):
    v = lambda a, b, c: float(f(np.array(a), np.array(b), np.array(c)))
    for _ in range(300):
        d = v(x, y, z)
        if d < .001: break
        y += d * .6
    e = 2e-3; return Vector((x, y, z)), Vector((v(x + e, y, z) - v(x - e, y, z), v(x, y + e, z) - v(x, y - e, z), v(x, y, z + e) - v(x, y, z - e))).normalized()
def pinta(o, fn):
    """cor por vértice a partir da posição"""
    n = len(o.data.vertices); P = np.empty(n * 3, np.float32); o.data.vertices.foreach_get("co", P); P = P.reshape(-1, 3); C = np.ones((n, 4), np.float32); C[:, :3] = fn(P[:, 0], P[:, 1], P[:, 2])
    a = o.data.color_attributes.new("cor", "FLOAT_COLOR", "POINT"); a.data.foreach_set("color", C.ravel()); return o
def vinil(**k):
    m = mat("#ffffff", **{**dict(rough=.82, coat=0, spec=.25, sheen=.3, sss=.1, sss_cor=(1, .5, .3), sss_esc=.08, bump=.22, bump_esc=34), **k}); T = m.node_tree; a = T.nodes.new("ShaderNodeVertexColor"); a.layer_name = "cor"; T.links.new(a.outputs[0], T.nodes["Principled BSDF"].inputs["Base Color"]); return m
CAR, CRE, MAR = (np.array(lin(h)[:3]) for h in ("#E88428", "#FFF3E0", "#9C4714"))
mix = lambda a, b, t: a + (b - a) * t[:, None]
def monta(cam):
    mira(cam, 8); g = vazio(rot=(0, 0, -10)); h = vazio(at=(0, 0, 0), rot=(5, 6, -4), pai=g, esc=.95); vin = vinil()
    def cor_cab(x, y, z):
        a = np.abs(x); foc = np.minimum(el(a, y, z, (.12, -.95, -.36), (.54, .62, .42)), 9); testa = np.where(y < 0, a - (.1 + .13 * suave(z, .1, .9)), 9); t = 1 - suave(smin(foc, testa, .25), -.012, .022)
        c = mix(np.tile(CAR, (len(x), 1)), CRE, t); return mix(c, MAR, 1 - suave(orelha(x, y, z) - cabeca(x, y, z), -.03, .05))
    pinta(sdf(cab_orelhas, (-1.65, -1.4, -.95), (1.65, 1, 1.1), vin, 230, 1., pai=h), cor_cab)
    # olhos
    olho = vinil(rough=.15, coat=.8, coat_rough=.06, sss=0, spec=.4, sheen=0, bump=0); luz = mat("#ffffff", rough=.2, emit=1.2)
    for s in (-1, 1):
        p, n = poe_em(cabeca, .41 * s, .03); e = vazio(p - n * .07, tuple(math.degrees(a) for a in alinha(n).to_euler()), h)
        pinta(esfera(1, olho, pai=e, esc=(.245, .275, .15)), lambda x, y, z: mix(np.tile(np.array([.012, .005, .003]), (len(x), 1)), np.array([.2, .06, .015]), 1 - suave(y + .25 * x * x, -.95, -.15)))
        for x, y, r in ((-.36, .4, .062), (.4, -.38, .03)): z = math.sqrt(1 - x * x - y * y); esfera(r, luz, (x * .245, y * .275, z * .15), tuple(math.degrees(a) for a in alinha((x / .245, y / .275, z / .15)).to_euler()), e, (1, 1, .22))
    # nariz, boca e língua
    p, n = poe_em(cabeca, 0, -.15); nar = mat("#2A1410", rough=.2, coat=1, coat_rough=.06)
    sdf(lambda X, Y, Z: smin(el(np.abs(X), Y, Z, (.08, 0, .03), (.135, .12, .095)), el(X, Y, Z, (0, 0, -.045), (.09, .1, .08)), .1), (-.28, -.16, -.2), (.28, .15, .2), nar, 70, 1., at=p + Vector((0, -.02, .01)), pai=h)
    boca = mat("#3B1710", rough=.4); L = lambda pts, r=.04: tubo([poe_em(cabeca, x, z)[0] for x, z in pts], r, boca, pai=h)
    L([(0, -.24), (0, -.33), (0, -.41)])
    for s in (-1, 1): L([(0, -.41), (.05 * s, -.47), (.14 * s, -.5), (.24 * s, -.46), (.3 * s, -.38)])
    lp, ln = poe_em(cabeca, 0, -.52); lg = mat("#FF6F7D", rough=.25, coat=.6, sss=.2, sss_cor=(1, .3, .3))
    sdf(lambda X, Y, Z: el(X, Y, Z, (0, 0, 0), (.115, .06, .13)) + .012 * np.exp(-(X / .018) ** 2) * (Y < 0), (-.15, -.1, -.17), (.15, .1, .17), lg, 60, 1., at=lp + Vector((0, .0, -.01)), rot=(-12, 0, 0), pai=h)
    # corpo com peito branco
    def cor_corpo(x, y, z):
        t = 1 - suave(np.where(y < -.1, np.abs(x) - .3 - .28 * (z + 1.5), 9), -.03, .03); t = np.maximum(t, 1 - suave(z, -1.76, -1.7)); return mix(np.tile(CAR, (len(x), 1)), CRE, t)
    pinta(sdf(corpo, (-1.15, -1.1, -2.12), (1.15, .95, -.55), vin, 190, 1., pai=g), cor_corpo)
    pinta(sdf(rabo, (.35, .4, -1.9), (1.7, 1., -.5), vin, 90, 1., pai=g), lambda x, y, z: mix(np.tile(CAR, (len(x), 1)), CRE, suave(z, -.98, -.92)))
    dedo = mat("#D3A273", rough=.45)
    for s in (-1, 1):
        for d in (-.085, .085): q = [poe_em(corpo, s * .35 + d, -1.76 - .02 * i) for i in range(9)]; tubo([a + b * .002 for a, b in q], .024, dedo, pai=g, raios=[.3, .7] + [1] * 5 + [.7, .3])
    # coleira e medalha
    col = mat("#FF3F38", rough=.25, coat=.7, sss=.1); c = vazio((0, -.02, -.84), (12, 0, 0), g, (1.08, 1.06, 1.15))
    torno([(.6 + .06 * math.cos(R(a)), .11 * math.sin(R(a))) for a in range(0, 361, 20)], col, 96, pai=c, sub=1)
    escu = mat("#8A4A0C", rough=.5); ouro = mat("#FFC23D", rough=.34, metal=.6, coat=.4, coat_rough=.15); md = vazio((0, -.84, -1.22), (80, 0, 0), g, 1.5)
    torno([(0, -.03), (.16, -.03), (.19, -.01), (.19, .025), (.165, .04), (.14, .025), (0, .025)], ouro, 64, pai=md)
    for x, y, q in ((0, -.03, .058), (-.075, .03, .028), (-.027, .072, .03), (.027, .072, .03), (.075, .03, .028)): esfera(q * 1.12, escu, (x, y, .03), pai=md, esc=(1, .85, .5), n=24)
    tubo([(.06 * math.cos(R(a)), 0, .06 * math.sin(R(a))) for a in range(0, 360, 45)], .02, ouro, at=(0, -.76, -.95), rot=(0, 0, 90), pai=g, fecha=True)

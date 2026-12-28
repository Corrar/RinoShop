from kit import *
def ss(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def elip(X, Y, Z, a, b, c): k0 = np.sqrt((X / a) ** 2 + (Y / b) ** 2 + (Z / c) ** 2) + 1e-6; k1 = np.sqrt((X / a ** 2) ** 2 + (Y / b ** 2) ** 2 + (Z / c ** 2) ** 2) + 1e-6; return k0 * (k0 - 1) / k1
def smax(a, b, k): return -smin(-a, -b, k)
def capacete(X, Y, Z):
    """casco com três nervuras limpas (a do meio mais alta), faixa marcada na base e aba grossa; oco por baixo"""
    d = elip(X, Y, Z, 1.04, 1.2, 1.12)
    f = ss(Z, .24, .36); A = np.abs(X)
    d = d - f * (.16 * (1 - ss(A, .16, .2)) + .085 * (1 - ss(np.abs(A - .52), .08, .115)))
    base = smax(elip(X, Y, 0 * X, 1.09, 1.26, 1), np.abs(Z - .1) - .13, .05); d = smin(np.maximum(d, -Z), base, .05)
    e = elip(X, Y, 0 * X, 1.2, 1.38, 1); v = elip(X, Y + .55, 0 * X, 1.0, 1.24, 1); q = smin(e, v, .3)
    fr = np.maximum(-Y - .8, 0); zc = .0 - .16 * fr ** 1.5 - .1 * np.maximum(-Y - .3, 0) * X ** 2; w = np.abs(Z - zc) - .02
    r = .07; aba = np.hypot(np.maximum(q + r, 0), np.maximum(w, 0)) + np.minimum(np.maximum(q + r, w), 0) - r
    d = smin(d, aba, .07)
    return np.maximum(d, -elip(X, Y, Z + .1, .96, 1.13, 1.05))
def cabeca(X, Y, Z):
    def cil(x0, x1, r0, ch):  # disco chanfrado no eixo X
        a, b = np.hypot(Y, Z) - r0 + ch, np.abs(X - (x0 + x1) / 2) - (x1 - x0) / 2 + ch; return np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - ch
    d = cil(-1.0, -.66, .33, .07); d = smin(d, cil(-.75, -.2, .22, .04), .14)
    q = np.stack([np.abs(X) - .17, np.abs(Y) - .17, np.abs(Z) - .2]); d = smin(d, np.sqrt((np.maximum(q, 0) ** 2).sum(0)) + np.minimum(q.max(0), 0) - .1, .12)
    # unha: arco grosso que desce e afina, com fenda em V
    cx, cz, R0 = .1, -.95, 1.0; ax, az = X - cx, Z - cz; t = np.arctan2(ax, az) * R0; ra = np.hypot(ax, az) - R0; L = 1.0; s = np.clip(t / L, 0, 1)
    h = .19 * (1 - s) + .055; w = .2 + .1 * ss(s, .1, .7)
    u = smax(smax(np.abs(ra) - h, np.abs(Y) - w, .08), smax(t - L, -t, .02), .07); fenda = (.02 + .15 * np.clip((s - .3) / .7, 0, 1) - np.abs(Y)) * .95
    u = smax(u, np.where(s > .3, fenda, -1.), .03); return smin(d, u, .1)
def aco(rough=.3):
    """aço acetinado: tom pela direção do reflexo, sem faixa dura"""
    m = mat("#ffffff", rough=rough, metal=1.); T = m.node_tree; N, L = T.nodes, T.links; tc, sp, mr, rp = (N.new("ShaderNode" + x) for x in ("TexCoord", "SeparateXYZ", "MapRange", "ValToRGB"))
    mr.inputs[1].default_value = -1; L.new(tc.outputs["Reflection"], sp.inputs[0]); L.new(sp.outputs[2], mr.inputs[0]); L.new(mr.outputs[0], rp.inputs[0]); e = rp.color_ramp.elements; rp.color_ramp.interpolation = "EASE"
    e[0].color = lin("#A9AFB6"); e[1].color = lin("#E9EDF1")
    for q, h in ((.35, "#828D9A"), (.55, "#B4BDC7"), (.78, "#DDE3E9")): e.new(q).color = lin(h)
    L.new(rp.outputs[0], N["Principled BSDF"].inputs["Base Color"]); return m
def monta(cam):
    mira(cam, 15)
    am = mat("#FBCB00", rough=.38, coat=.35, coat_rough=.22, spec=.2); esc = mat("#46566C", rough=.5, coat=.2); metal = aco()
    g = vazio(rot=(0, 0, -36), pai=vazio(rot=(-17, 0, 0))); h = vazio(rot=(-6, 0, 0), pai=g)
    sdf(capacete, (-1.3, -1.9, -.6), (1.3, 1.5, 1.3), am, n=270, pai=h)
    # carneira que aparece por baixo e fenda lateral com encaixe
    torno([(.9, -.2), (.97, -.21), (.985, -.1), (.97, .06), (.9, .06)], esc, 96, pai=h, esc=(1, 1.17, 1), sub=1)
    def jug(u, v):  # jugular: cinta que desce de um lado e sobe do outro
        t = math.pi * u; return (1.0 * math.cos(t), -.25 - .5 * math.sin(t) + .12 * (v - .5), -.05 - .46 * math.sin(t) ** .7 + .26 * (v - .5))
    superficie(jug, 60, 4, esc, .06, pai=h)
    m = vazio(at=(-.2, -2.0, .1), rot=(8, 0, 0), esc=.8); m2 = vazio(rot=(0, 0, -34), pai=vazio(rot=(0, 47, 0), pai=m))
    p = vazio(at=(0, 0, 1.4), pai=m2)
    sdf(cabeca, (-1.1, -.42, -.9), (1.2, .42, .4), metal, n=200, blur=1.1, pai=p)
    mad = mat("#D98A42", rough=.4, coat=.4, coat_rough=.2, cor2="#A85C22", mancha=5, contraste=.5); cor = mat("#F0402F", rough=.36, coat=.4, coat_rough=.22)
    k = 7.; pf = [(.21, -.6), (.2, -.4), (.18, -.1), (.17, .4), (.175, .9), (.18, 1.25), (.18, 1.74), (.14, 1.77), (0, 1.77)]
    torno([(r, z / k) for r, z in pf], mad, n=48, pai=m2, esc=(1, .84, k), sub=2)
    torno([(0, -1.3), (.15, -1.3), (.245, -1.24), (.285, -1.1), (.275, -.85), (.245, -.6), (.23, -.52), (.18, -.51)], cor, n=48, pai=m2, esc=(1, .86, 1), sub=2)

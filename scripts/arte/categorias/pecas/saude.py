from kit import *
def coracao(X, Y, Z):
    """coração inflado clássico em forma suave: eps arredonda o vinco de cima e a ponta"""
    X, Z = X / 1.1, Z / 1.05 + .06; Y = Y * 1.42
    return (X * X + Y * Y + Z * Z - 1 - Z * np.cbrt(X * X + .03 * Y * Y + .0012)) * .42
def frente(x, z):
    f = lambda a, b, c: float(coracao(np.array(a), np.array(b), np.array(c))); y = -1.2
    for _ in range(300):
        d = f(x, y, z)
        if d < .001: break
        y += d * .6
    e = 1e-3; n = Vector((f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e))).normalized(); return Vector((x, y, z)), n
def suaviza(P, k=4):
    for _ in range(k): P = [P[0]] + [(P[i - 1] + P[i] * 2 + P[i + 1]) / 4 for i in range(1, len(P) - 1)] + [P[-1]]
    return P
def crom(pts, n):
    """curva 2D suave que passa pelos pontos"""
    P = [np.array(p, float) for p in pts]; P = [2 * P[0] - P[1]] + P + [2 * P[-1] - P[-2]]; o = []
    for k in range(n + 1):
        t = min(k / n, .99999) * (len(P) - 3); i = int(t); t -= i; a, b, c, d = P[i:i + 4]; o.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return o
def aco(rough=.27):
    """aço acetinado: claro em cima, mais escuro no meio, conforme a direção do reflexo"""
    m = mat("#ffffff", rough=rough, metal=1.); T = m.node_tree; N, L = T.nodes, T.links; tc, sp, mr, rp = (N.new("ShaderNode" + x) for x in ("TexCoord", "SeparateXYZ", "MapRange", "ValToRGB"))
    mr.inputs[1].default_value = -1; L.new(tc.outputs["Reflection"], sp.inputs[0]); L.new(sp.outputs[2], mr.inputs[0]); L.new(mr.outputs[0], rp.inputs[0]); e = rp.color_ramp.elements; rp.color_ramp.interpolation = "EASE"
    e[0].color = lin("#B9C2CC"); e[1].color = lin("#FFFFFF")
    for q, h in ((.36, "#8E99A6"), (.55, "#D3DAE1"), (.75, "#FFFFFF")): e.new(q).color = lin(h)
    L.new(rp.outputs[0], N["Principled BSDF"].inputs["Base Color"]); return m
def monta(cam):
    mira(cam, 9, 8); c = vazio(rot=(0, 3, 0))
    verm = mat("", rough=.38, degrade=("#D91E12", "#FF4431"), coat=.4, coat_rough=.24, sss=.06, sss_cor=(1, .3, .15), sss_esc=.12)
    metal = aco(); teal = mat("#0C97A3", rough=.32, coat=.45, coat_rough=.2, sss=.04); borr = mat("#0A7682", rough=.38, coat=.35, coat_rough=.25)
    sdf(coracao, (-1.4, -.85, -1.2), (1.4, .85, 1.3), verm, 170, 1., pai=c)
    def sobre(pts, r, n=40, folga=.86, extra=None):
        P = []
        for k, (x, z) in enumerate(crom(pts, n)): p, nn = frente(x, z); P.append(p + nn * (r * folga + (extra(k / n) if extra else 0)))
        return suaviza(P)
    # campânula no lóbulo direito, encostada
    p, n = frente(.56, .3); n = (n + Vector((-.1, -.35, 0))).normalized(); d = Vector((-.12, 0, -1)); d = (d - n * d.dot(n)).normalized()
    Mx = Matrix((d, n.cross(d), n)).transposed().to_4x4(); Mx.translation = p - n * .05; a = vazio(pai=c); a.matrix_basis = Mx @ Matrix.Scale(.98, 4)
    torno([(0, 0), (.42, 0), (.48, .02), (.505, .07), (.49, .13), (.43, .16), (0, .16)], borr, 96, pai=a)
    torno([(.2, .12), (.4, .12), (.425, .15), (.425, .19), (.395, .225), (.345, .23), (.31, .205), (.0, .2)], metal, 96, pai=a)
    torno([(.0, .2), (.215, .2), (.23, .215), (.225, .25), (.19, .285), (.1, .305), (0, .31)], metal, 96, pai=a)
    torno([(0, 0), (.085, 0), (.085, .1), (.12, .12), (.12, .17), (.09, .19), (.085, .26), (0, .26)], metal, 40, at=(.38, 0, .1), rot=(0, 90, 0), pai=a)
    w = lambda x, y, z: a.matrix_basis @ Vector((x, y, z))
    # tubo: do Y, desce pela frente do coração, faz o U e sobe até a campânula
    r = .108; Y0 = (-.46, .1)
    tubo([*sobre([Y0, (-.47, -.12), (-.42, -.32), (-.26, -.53), (.04, -.61), (.34, -.51)], r, 46), w(.8, -.01, .09), w(.68, 0, .1), w(.57, 0, .1)], r, teal, pai=c)
    # Y e hastes
    for s, pts in ((-1, [(-.49, .06), (-.6, .2), (-.78, .4), (-.83, .66), (-.7, .9)]), (1, [(-.43, .06), (-.32, .2), (-.13, .4), (-.1, .66), (-.24, .88)])):
        P = sobre(pts, .078, 30, extra=lambda t: .03 * math.sin(math.pi * t)); tubo(P, .078, metal, pai=c)
        t = (P[-1] - P[-3]).normalized(); esfera(.135, teal, P[-1] + t * .05, tuple(math.degrees(q) for q in alinha(t).to_euler()), c, (1, 1, 1.15))
    p, n = frente(-.46, .1); u = Vector((0, 0, 1)); u = (u - n * u.dot(n)).normalized(); torno([(0, -.17), (.1, -.17), (.13, -.13), (.15, .02), (.165, .1), (.13, .15), (0, .16)], teal, 48, at=p + n * .09, rot=tuple(math.degrees(q) for q in alinha(u).to_euler()), pai=c)

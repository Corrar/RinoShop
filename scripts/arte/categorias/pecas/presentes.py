from kit import *
def curva(pts):
    """Catmull-Rom centrípeta simples: t de 0 a 1 -> Vector"""
    P = [Vector(p) for p in pts]; P = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]; n = len(P) - 3
    def f(t):
        t = min(max(t, 0), .99999) * n; i = int(t); t -= i; a, b, c, d = P[i:i + 4]
        return .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
    return f
def alca(mf, pai, L, A, larg, elev, az, fase, at=(0, 0, 0), giro=0):
    """alça do laço: fita que sai franzida do nó, abre, dá a volta e retorna"""
    def P(u): s = math.sin(math.pi * u); return Vector((L * (.5 - .5 * math.cos(2 * math.pi * u)) ** .9, 0, A * math.sin(2 * math.pi * u) * s ** .55))
    def f(u, v):
        q = 2 * v - 1; p = P(u); t = (P(min(u + .004, 1)) - P(max(u - .004, 0))).normalized(); n = Vector((-t.z, 0, t.x)); s = math.sin(math.pi * u); ab = s ** .7
        w = larg * (.24 + .76 * ab); prega = .040 * math.cos(2.0 * math.pi * q + fase) * math.exp(-(p.x / L / .55) ** 2) * min(1, s * 4 + .5) + .012 * math.sin(1.6 * math.pi * q + fase + 3 * u) * ab
        prega += .016 * math.exp(-((abs(q) - .93) / .05) ** 2) * ab
        bojo = .10 * (1 - q * q) * ab; return p + Vector((0, 1, 0)) * q * w * .5 + n * (prega + bojo) + Vector((.05 * q * ab * L, 0, 0)) * math.sin(fase)
    superficie(f, 72, 48, mf, .02, at, (giro, -elev, az), pai)
def ponta(mf, pai, pts, lados, larg, fase):
    """ponta solta com corte em V; lados = direção da largura no começo e no fim"""
    c = curva(pts); a, b = Vector(lados[0]).normalized(), Vector(lados[1]).normalized()
    def f(u, v):
        q = 2 * v - 1; u2 = u * (1 - .10 * (1 - abs(q)) * u ** 3); p = c(u2); t = (c(min(u2 + .01, 1)) - c(max(u2 - .01, 0))).normalized(); l = a.lerp(b, min(1, u2 * 1.6)); l = (l - t * l.dot(t)).normalized(); n = t.cross(l)
        w = larg * (.34 + .66 * min(1, u2 / .42) ** .8); return p + l * q * w * .5 + n * (.03 * math.cos(2 * math.pi * q + fase) * math.exp(-(u2 / .28) ** 2) + .012 * math.sin(1.5 * math.pi * q + 4 * u2) + .016 * math.exp(-((abs(q) - .92) / .06) ** 2))
    superficie(f, 60, 40, mf, .02, pai=pai)
def monta(cam):
    G = 30; mira(cam, 24, G); g = vazio()
    corpo = mat("", rough=.32, coat=.45, coat_rough=.18, sss=.06, degrade=("#D3200F", "#FF5238")); tampa = mat("#FA3D28", rough=.28, coat=.55, coat_rough=.15, sss=.06); fita = mat("#FFCB45", rough=.27, coat=.5, coat_rough=.13, metal=.12, spec=.6)
    B, HB, T, HT = 1.0, 1.30, 1.09, .42
    caixa(2 * B, 2 * B, HB, corpo, .05, (0, 0, HB / 2), pai=g); caixa(2 * T, 2 * T, HT, tampa, .07, (0, 0, HB + .02), pai=g, seg=7); z = HB + .02 + HT / 2
    # fita em cruz: acompanha o corpo e a tampa
    lf, e = .42, .045
    for rz in (0, 90):
        k = vazio((0, 0, 0), (0, 0, rz), g); caixa(lf, 2 * B + 2 * e, HB + e, fita, .044, (0, 0, HB / 2), pai=k, seg=3)
        caixa(lf, 2 * T + 2 * e, HT + 2 * e, fita, .10, (0, 0, HB + .02), pai=k, seg=8)
    # bolinhas discretas em relevo nas duas faces que aparecem
    bol = mat("#FF7560", rough=.3, coat=.5); b0 = torno([(0, -.01), (.078, -.01), (.078, .004), (.066, .013), (0, .015)], bol, n=36)
    for rz, q in ((0, "frente"), (90, "lado")):
        k = vazio((0, 0, 0), (0, 0, rz), g)
        for sx in (-1, 1):
            for x, hs in ((.40, (.22, .60, .98)), (.62, (.41, .79)), (.84, (.22, .60, .98))):
                for h in hs: copia(b0, (sx * x, -B, h), (90, 0, 0), k)
    bpy.data.objects.remove(b0)
    # laço
    l = vazio((0, 0, z + .20), (0, 0, G), g)
    for s, az in ((1, 0), (-1, 180)):
        alca(fita, l, 1.12, .42, .66, 20, az - 4 * s, .4 + s * .5, (.10 * s, -.05, .02), 24 * s); alca(fita, l, .82, .32, .54, 56, az + 8 * s, 1.7 + s * .4, (.05 * s, .16, .08), 20 * s)
    def no(X, Y, Z): return ((np.abs(X / (.27 + .25 * Z ** 2)) ** 2.6 + np.abs(Y / .27) ** 2.3 + np.abs(Z / .29) ** 2.3) ** .42 - 1) * .26 + .014 * np.cos(X * 20 + 2.2 * np.sin(Z * 5 + 1))
    sdf(no, (-.36, -.36, -.36), (.36, .36, .36), fita, 90, .8, at=(0, -.14, .06), rot=(24, 0, 0), pai=l)
    y = z + .03
    ponta(fita, g, [(-.02, -.1, y + .12), (-.28, -.45, y + .13), (-.50, -.85, y + .06), (-.60, -T - .05, y - .06), (-.63, -T - .10, y - .42), (-.66, -T - .05, y - .85)], ((1, -.5, 0), (1, 0, .12)), .48, .3)
    ponta(fita, g, [(.1, .02, y + .12), (.5, .22, y + .13), (.86, .42, y + .06), (T + .05, .54, y - .06), (T + .10, .57, y - .36), (T + .05, .60, y - .72)], ((-.3, 1, 0), (0, 1, -.12)), .48, 1.2)

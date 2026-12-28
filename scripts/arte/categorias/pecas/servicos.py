from kit import *
def cx3(X, Y, Z, w, d, h, r): q = [np.abs(X) - w / 2 + r, np.abs(Y) - d / 2 + r, np.abs(Z) - h / 2 + r]; return np.sqrt(sum(np.maximum(a, 0) ** 2 for a in q)) + np.minimum(np.maximum(np.maximum(q[0], q[1]), q[2]), 0) - r
def grossa(d2, Y, esp, r): return np.hypot(np.maximum(d2 + r, 0), np.maximum(np.abs(Y) - esp / 2 + r, 0)) + np.minimum(np.maximum(d2 + r, np.abs(Y) - esp / 2 + r), 0) - r
def seg2(X, Z, a, b): dx, dz = b[0] - a[0], b[1] - a[1]; t = np.clip(((X - a[0]) * dx + (Z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1); return np.hypot(X - a[0] - t * dx, Z - a[1] - t * dz)
def smax(a, b, k): return -smin(-a, -b, k)
BW, BD, BH = 2.55, 1.5, 1.15
def corpo(X, Y, Z):
    k = 1 + .08 * (Z / BH - .5); x, y = X / k, Y / k; z = Z - BH / 2; d = cx3(x, y, z, BW, BD, BH, .18)
    d = smin(d, cx3(x, y, Z - BH + .1, BW + .18, BD + .18, .24, .11), .05)   # borda grossa
    d = smax(d, -(cx3(x, y, Z - BH / 2 - .35, BW - .24, BD - .24, BH + .5, .12)), .05)
    p = cx3(x, 0 * y, Z - .56, 1.34, 9, .56, .16); return smax(d, -np.maximum(p, np.abs(y + BD / 2) - .085), .03)  # painel rebaixado
def chave(X, Y, Z):
    """chave de boca: cabeça larga aberta e cabo com rebaixo"""
    a = R(16); c, s = math.cos(a), math.sin(a); x, z = X, Z - 1.0; u, v = c * x + s * z, -s * x + c * z
    b = np.hypot(x / 1.04, z) - .47; boca = np.maximum(np.abs(u) - .19, -(v + .02)); boca = np.minimum(boca, np.hypot(u, v) - .19); d = smax(b, -boca, .04)
    d = smin(d, np.maximum(np.abs(X) - .19, np.maximum(Z - .70, -Z - 1.3)), .2); w = grossa(d, Y, .24, .075)
    return smax(w, -np.maximum(seg2(X, Z, (0, .25), (0, -1.1)) - .085, .075 - np.abs(Y)), .02)
AB = 13
def mandibula(sg):
    def f(X, Y, Z):
        a = R(AB) * sg; c, s = math.cos(a), math.sin(a); x, z = (c * X - s * Z) * sg, s * X + c * Z   # abre a ponta para o lado sg
        t = np.clip((z - .1) / .85, 0, 1); d = smax(x - (.33 - .17 * t ** 1.5), np.maximum(.012 + .012 * np.sin(z * 62) * (z > .34) - x, np.maximum(z - .92, -z)), .05)
        d = smin(d, np.hypot(X, Z) - .30, .10); return grossa(d, Y, .28, .08)
    return f
def monta(cam):
    mira(cam, 19); g = vazio(rot=(0, 0, 22))
    cor = mat("#F2441F", rough=.32, coat=.5, coat_rough=.1); painel = mat("#FF7F3A", rough=.32, coat=.5, coat_rough=.1); roxo = mat("#6C47D8", rough=.36, coat=.4); am = mat("#FFC20A", rough=.26, coat=.6); fundo = mat("#7E2413", rough=.8)
    aco = mat("#CCD5DF", rough=.28, metal=.55, coat=.3, coat_rough=.15); escuro = mat("#4B4670", rough=.4, coat=.3); az = mat("#1E7BFF", rough=.33, coat=.5)
    sdf(corpo, (-1.5, -.95, 0), (1.5, .95, 1.25), cor, n=230, pai=g); caixa(BW - .2, BD - .2, .05, fundo, .02, (0, 0, .42), pai=g)
    caixa(1.26, .06, .48, painel, .028, (0, -BD / 2 + .06, .56), pai=g)
    for z in (.45, .56, .67): caixa(.86, .05, .055, cor, .024, (0, -BD / 2 + .02, z), pai=g)
    caixa(BW + .04, BD + .04, .24, roxo, .10, at=(0, 0, .09), pai=g, seg=8)   # base
    for x in (-.93, .93): caixa(.3, .13, .44, am, .055, at=(x, -.85, .88), pai=g); caixa(.18, .06, .1, roxo, .028, at=(x, -.92, .81), pai=g)   # travas
    # alça
    P = [(-1.08, .1, .85), (-1.08, .1, 1.25), (-1.07, .1, 1.72), (-.8, .1, 1.90), (0, .1, 1.92), (.8, .1, 1.90), (1.07, .1, 1.72), (1.08, .1, 1.25), (1.08, .1, .85)]
    tubo(P, .115, roxo, pai=g); tubo([(-.55, .1, 1.89), (-.2, .1, 1.91), (.2, .1, 1.91), (.55, .1, 1.89)], .16, cor, pai=g)
    # chave de boca: pé no fundo, cabo escorado na borda esquerda
    sdf(chave, (-.55, -.15, -1.3), (.55, .15, 1.5), aco, n=230, at=(-1.10, -.28, 1.52), rot=(3, -15, 0), pai=g)
    # chave de fenda: haste à mostra, cabo com sulcos fundos, encostada na alça
    c = vazio(at=(-.13, -.38, 1.22), rot=(-1, -2, 0), pai=g, esc=1.16)
    torno([(0, -.7), (.075, -.7), (.075, .5)], aco, n=32, pai=c); torno([(.06, .36), (.17, .37), (.19, .45), (.17, .54), (.1, .56)], escuro, pai=c)
    def gomo(a, r, z): k = max(0, min(1, (z - .72) / .12)) * max(0, min(1, (1.38 - z) / .14)); return (r * (1 - .17 * k * (.5 - .5 * math.cos(7 * a)) ** 2.2), z)
    torno([(0, .52), (.16, .52), (.225, .58), (.23, .66), (.195, .73), (.235, .82), (.26, .98), (.26, 1.2), (.245, 1.36), (.18, 1.47), (.09, 1.51), (0, 1.515)], am, n=126, pai=c, fn=gomo)
    # alicate aberto: cabos azuis entrando na caixa, escorado na borda direita
    p = vazio(at=(.98, -.30, 1.92), rot=(3, 15, 0), pai=g)
    for sg in (-1, 1): sdf(mandibula(sg), (-.6, -.2, -.35), (.6, .2, 1.05), aco, n=170, pai=p)
    torno([(0, -.21), (.10, -.21), (.125, -.19), (.125, .19), (.10, .21), (0, .21)], escuro, 40, rot=(90, 0, 0), pai=p)
    for s in (-1, 1): tubo([(s * .13, 0, -.16), (s * .24, 0, -.30), (s * .36, 0, -.55), (s * .37, 0, -.9), (s * .27, 0, -1.3)], .125, az, pai=p, raios=[.8, 1, 1, 1, .95])

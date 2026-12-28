from kit import *
def arred(w, h, r, n=14, cx=0., cz=0.):
    """retângulo arredondado (x, z), anti-horário"""
    p = []
    for sx, sz, a0 in ((1, -1, -90), (1, 1, 0), (-1, 1, 90), (-1, -1, 180)):
        p += [(cx + sx * (w / 2 - r) + r * math.cos(R(a0 + 90 * i / n)), cz + sz * (h / 2 - r) + r * math.sin(R(a0 + 90 * i / n))) for i in range(n + 1)]
    return p
def engrenagem(m, r, esp, at, rot, pai):
    """8 dentes gordos fundidos no disco, quinas bem redondas e furo no meio"""
    q = .17 * r / .8; H = esp / 2
    def f(X, Y, Z):
        d = np.hypot(X, Z) - .74 * r
        for k in range(4):
            a = math.pi * k / 4 + math.pi / 8; u = X * math.cos(a) + Z * math.sin(a); v = -X * math.sin(a) + Z * math.cos(a)
            ar = .12 * r; w = .215 * r - .10 * (np.abs(u) - .74 * r); dx = np.abs(u) - r + ar; dz = np.abs(v) - w + ar
            d = smin(d, np.hypot(np.maximum(dx, 0), np.maximum(dz, 0)) + np.minimum(np.maximum(dx, dz), 0) - ar, .10 * r)
        d = np.maximum(d, .36 * r - np.hypot(X, Z)); a, b = d + q, np.abs(Y) - H + q
        return np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - q
    return sdf(f, (-r, -H, -r), (r, H, r), m, 200, .9, at, rot, pai)
def monta(cam):
    # o painel gira para a luz principal (frente clara) e a câmera vê a espessura à direita
    mira(cam, 10, 9); g = vazio(rot=(-7, -8, -16))
    verm = mat("#FB260E", rough=.34, coat=.35, coat_rough=.2, sss=.04); creme = mat("#FFF5E0", rough=.42, coat=.25, coat_rough=.22, sss=.05, sss_cor=(1, .8, .6))
    am = mat("#FFD21C", rough=.3, coat=.35, coat_rough=.16, sss=.05); bar = lambda c: mat(c, rough=.42, coat=.16, coat_rough=.12, spec=.15)
    amb, lar, bverm = bar("#FFC40A"), bar("#FF8E00"), bar("#F21A02")
    W, H, E = 2.95, 2.55, .56; F = -E / 2
    # corpo vermelho com moldura saliente e miolo creme
    chapa(arred(W, H, .48), E, verm, .13, pai=g, seg=8, furos=(arred(W - .42, H - .42, .30)[::-1],))
    chapa(arred(W - .3, H - .3, .36), E - .2, creme, .04, at=(0, -.02, 0), pai=g, seg=5); chapa(arred(W - .2, H - .2, .40), .1, verm, .04, at=(0, E / 2 - .08, 0), pai=g)
    # barras gordinhas
    b0 = -H / 2 + .40
    for x, h, m in ((-.84, .76, amb), (-.15, 1.20, lar), (.54, 1.64, bverm)): chapa(arred(.56, h, .23, cx=x, cz=b0 + h / 2), .44, m, .17, at=(0, F + .02, 0), pai=g, seg=10)
    # engrenagem presa ao painel por um eixo vermelho, que também limpa o fundo do furo
    e = vazio((1.27, F - .46, -.88), (3, 12, 0), g); engrenagem(am, .86, .50, (0, 0, 0), (0, 0, 0), e)
    chapa([(.40 * math.cos(2 * math.pi * k / 64), .40 * math.sin(2 * math.pi * k / 64)) for k in range(64)], .34, mat("#E3240E", rough=.45, coat=.1, spec=.3), .03, at=(0, .27, 0), pai=e)

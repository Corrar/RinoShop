from kit import *
# secador em coordenadas próprias: eixo do cano = X (bico em -x, entrada de ar em +x), cabo para baixo (-z); escova raquete inteira na frente
S = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
def smax(a, b, k): return -smin(-a, -b, k)
def monta(cam):
    mira(cam, 13, 0); base = vazio(); g = vazio((0, 0, 0), (0, 0, 24), vazio((0, 0, 0), (0, 11, 0), base))
    corpo = mat("#FF4E3C", rough=.36, coat=.35, coat_rough=.24, sss=.05); junta = mat("#B92A1E", rough=.5)
    escuro = mat("#8E2A5E", rough=.42, coat=.25, coat_rough=.3, spec=.35); fundo = mat("#3E1530", rough=.6)
    ouro = mat("#FFCB94", rough=.3, metal=1.); creme = mat("#FFF0DE", rough=.4, coat=.3, coat_rough=.25, sss=.1)
    xs = np.linspace(-.95, .95, 60); rs = .47 + .24 * S(-.8, .3, xs) - .05 * S(.55, .95, xs)
    def f(X, Y, Z):
        q = np.hypot(Y, Z); r = np.interp(X, xs, rs); r = r - .022 * np.exp(-((X - .52) / .02) ** 2)   # sulco da junção
        cano = smax(q - r, np.abs(X) - .9, .1); cx = .26 + .14 * (Z + .5); hx, hy = .3 + .03 * np.cos((Z + 1) * 2.2), .23
        cabo = np.maximum((np.sqrt(((X - cx) / hx) ** 2 + (Y / hy) ** 2) - 1) * .23, np.maximum(-1.5 - Z, Z - .1)); return smin(cano, cabo, .24)
    sdf(f, (-1, -.7, -1.7), (1, .7, .7), corpo, n=200, blur=1.2, pai=g)
    eixo = lambda perfil, m, x=0, n=96, esc=1., sub=1: torno(perfil, m, n, (x, 0, 0), (0, 90, 0), g, esc, sub)
    eixo([(.38, -.07), (.5, -.07), (.522, -.03), (.522, .06), (.5, .1), (.38, .1)], ouro, -.92)
    # bico concentrador: achata até a boca, que é aberta e escura por dentro
    n, vs, fs = 96, [], []; per = [(.42, 0), (.42, -.08), (.41, -.18), (.40, -.3), (.40, -.4), (.40, -.47), (.385, -.5), (.355, -.505), (.33, -.49), (.32, -.46), (.31, -.3), (.05, -.12)]
    for r, z in per:
        k = float(S(.02, .46, -z))
        for i in range(n):
            a = 2 * math.pi * i / n; c, s = math.cos(a), math.sin(a); e = 1 - .4 * k; vs.append((-.92 + z, math.copysign(abs(c) ** e, c) * r * (1 - .42 * k), math.copysign(abs(s) ** e, s) * r * (1 + .3 * k)))
    fs = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(len(per) - 1) for i in range(n)]
    o = malha(vs, fs, escuro, pai=g, sub=1); o.data.materials.append(fundo)
    for p in o.data.polygons: p.material_index = 1 if p.index >= 8 * n else 0
    # traseira: aro dourado e grade de anéis grossos
    eixo([(.4, -.05), (.665, -.05), (.695, 0), (.69, .06), (.64, .11), (.52, .11), (.495, .05), (.4, .02)], ouro, .88)
    eixo([(0, 0), (.52, 0)], fundo, .9, sub=0)
    for r in (.0, .22, .42): eixo([(max(r - .045, 0), .02), (max(r - .035, 0), .085), (r + .035 + .04 * (r == 0), .085), (r + .05 + .04 * (r == 0), .02)], creme, .9)
    for i in range(6): a = math.pi * i / 3 + .3; tubo([(.955, q * math.cos(a), q * math.sin(a)) for q in (.05, .2, .35, .5)], .026, creme, pai=g, grau=3)
    # botões grandes e fundo do cabo com pedaço curto de fio
    for z, h in ((-.82, .24), (-1.14, .17)): caixa(.21, .14, h, creme, .055, (.26 + .14 * (z + .5), -.225, z), (0, 8, 0), g)
    torno([(0, -1.74), (.78, -1.74), (1.0, -1.7), (1.08, -1.62), (1.08, -1.46), (1.04, -1.42), (.9, -1.42)], ouro, 80, (.125, 0, 0), (0, 0, 0), g, (.3, .235, 1))
    # ---------- escova raquete em pé na frente, no canto de baixo à esquerda
    b = vazio((-.72, -.95, -1.1), (-8, -30, 12), base, 1.08)   # cabo para baixo, cerdas para a câmera (-y)
    def raq(X, Y, Z):
        o = (np.sqrt((X / .47) ** 2 + ((Z - .28) / .62) ** 2) - 1) * .47; cb = np.hypot(X, Z - np.clip(Z, -1.05, -.2)) - (.105 + .035 * np.cos((Z + .75) * 5)); d2 = smin(o, cb, .18)
        r = .075; q = np.abs(Y) - .1 + r; return np.hypot(np.maximum(d2 + r, 0), np.maximum(q, 0)) + np.minimum(np.maximum(d2 + r, q), 0) - r
    sdf(raq, (-.6, -.15, -1.25), (.6, .15, .95), escuro, 170, 1., pai=b)
    alm = lambda x, z: math.sqrt(max(0, 1 - (x / .38) ** 2 - ((z - .29) / .52) ** 2))
    sdf(lambda X, Y, Z: (np.sqrt((X / .38) ** 2 + (Y / .11) ** 2 + ((Z - .29) / .52) ** 2) - 1) * .11, (-.4, -.13, -.25), (.4, .13, .83), mat("#FF9CB4", rough=.45, coat=.2, sss=.15), 130, 1., at=(0, -.09, 0), pai=b)
    cerda = torno([(0, 0), (.026, 0), (.022, .15), (.034, .175), (.036, .205), (.022, .235), (0, .24)], creme, 14)
    for j in range(7):
        z = -.09 + .127 * j
        for i in range(-2, 3):
            x = .135 * (i + (.5 if j % 2 else 0))
            if (x / .33) ** 2 + ((z - .29) / .47) ** 2 < 1: copia(cerda, (x, -.08 - .11 * alm(x, z), z), alinha((x * .5, -1, (z - .29) * .35)), b)
    bpy.data.objects.remove(cerda)

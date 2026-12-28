from kit import *
def roda(f, nu, nv, material, esp, pai, sub=1):
    """superficie() fechada em volta (u=1 é o mesmo ponto de u=0): pano sem costura"""
    vs = [f(i / nu, j / nv) for i in range(nu) for j in range(nv + 1)]; k = nv + 1
    o = malha(vs, [(i * k + j, (i + 1) % nu * k + j, (i + 1) % nu * k + j + 1, i * k + j + 1) for i in range(nu) for j in range(nv)], material, pai=pai, angulo=180)
    m = o.modifiers.new("e", "SOLIDIFY"); m.thickness = esp; m.offset = 0; m = o.modifiers.new("s", "SUBSURF"); m.levels = m.render_levels = sub; return o
def veio(m, esc):
    """estica as manchas do material num sentido: veio de madeira"""
    T = m.node_tree; mp = T.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = esc
    for l in list(T.links):
        if l.to_node.type == "TEX_NOISE" and l.to_socket.name == "Vector": s = l.from_socket; k = l.to_socket; T.links.remove(l); T.links.new(s, mp.inputs[0]); T.links.new(mp.outputs[0], k)
    return m
def monta(cam):
    mira(cam, 13, 0); g = vazio(rot=(0, 5, 16))
    tec = mat("", rough=.78, spec=.22, sss=.06, sss_cor=(1, .3, .2), sheen=.35, degrade=("#EE3323", "#FF5A46"), bump=.16, bump_esc=70)
    cetim = mat("#FFE6C2", rough=.5, coat=.12, coat_rough=.35, sss=.12, sss_cor=(1, .7, .4), sheen=.25)
    madeira = mat("#CC8A48", rough=.42, coat=.35, coat_rough=.2, cor2="#96551F", mancha=2.4, contraste=.55); veio(madeira, (.5, 7, 7))
    ouro = mat("#FFC04A", rough=.3, metal=.9)
    ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(min(1, max(0, (x - a) / (b - a))))
    # ---------- saia: pregas finas de larguras diferentes, vincos fundos e gomos macios
    fase = lambda a: 13 * a + 1.1 * math.sin(2 * a + .6) + .8 * math.sin(3 * a + 2) + .5 * math.sin(5 * a)
    def prega(a, v): c = .5 + .5 * math.cos(fase(a) + .35 * v * math.sin(3 * a + 1)); return c ** .55 - .62 + .16 * math.sin(4 * a + 1.3)
    def saia(u, v, k=1., dz=0.):
        a = 2 * math.pi * u; q = v ** .82; rx, ry = .545 + .81 * q + .1 * math.sin(math.pi * v), .33 + .6 * q + .06 * math.sin(math.pi * v)
        d = prega(a, v) * (.004 + .29 * ss(0, 1, v ** .8)) + .012 * math.sin(41 * a + 3 * math.sin(2 * a) + 2 * v) * ss(.05, .5, v) + .014 * math.sin(44 * a + 3 * math.sin(3 * a)) * (1 - ss(.02, .35, v))
        return ((rx * k + d) * math.sin(a), -(ry * k + d) * math.cos(a), .02 - 1.0 * v + dz + .05 * v * v * prega(a, 1))
    roda(saia, 300, 26, tec, .03, g)
    # forro contínuo: acompanha a barra e aparece por igual embaixo
    roda(lambda u, v: saia(u, .55 + .45 * v, .985, -.085 * v), 300, 10, cetim, .03, g)
    # ---------- corpo achatado, pano que cai das alças
    def corpo(u, v):
        a = 2 * math.pi * u; s = math.sin(a); f = math.cos(a); e = abs(s); c0, c1 = .53, .9; fr = f > 0
        meio = .5 if fr else .74
        zt = meio + (1.06 - meio) * min(1, e / c0) ** 1.1 if e < c0 else 1.06 - .34 * ss(c0 + .12, 1, e)
        z = v * zt; W = .53 + .19 * ss(.0, .5, z) - .06 * ss(.62, 1.05, z); D = .335 + .035 * ss(.02, .35, z) - .27 * ss(.4, 1.06, z)
        pg = (.016 * math.sin(15 * a) * (1 - ss(0, .3, z)) + .02 * math.sin(11 * s * (1 + .3 * z) + 1.2 * z + .6) * ss(.05, .3, z) * (1 - ss(.75, 1.0, z)) * (1 - e ** 4)) * (1 if fr else .5)
        return (s * W, -f * (D + pg) * (1 if fr else .85), z)
    roda(corpo, 200, 30, tec, .04, g); tubo([corpo(i / 160, 1) for i in range(160)], .03, tec, pai=g, fecha=True)
    # ---------- faixa e laço
    torno([(1.0, -.13), (1.27, -.13), (1.32, -.09), (1.27, 0), (1.2, .08), (1.15, .115), (.95, .115)], cetim, at=(0, 0, .01), pai=g, esc=(.545, .37, 1), sub=1)
    L = vazio((.08, -.5, .0), (0, 0, 6), g, 1.4)
    def alca(lado):
        def f(u, v):
            t = 2 * math.pi * u; x = .19 - .19 * math.cos(t); ab = math.sin(t); larg = .04 + .12 * ss(0, .3, x); w = v - .5
            return (lado * (x + .02 * math.cos(w * 5)), -.05 - .075 * ab - .02 * math.cos(w * 9) * ss(0, .3, x), w * 2 * larg + .04 * x * 2)
        superficie(f, 40, 12, cetim, .022, pai=L, sub=1)
        def cauda(u, v): w = u - .5; l = .07 + .12 * v; return (lado * (.04 + .17 * v + w * l), -.05 - .02 * math.sin(v * 3) - .27 * v ** .9 - .02 * math.cos(w * 9) * v, -.02 - .42 * v + .16 * (.5 - abs(w)) * v ** 5)
        superficie(cauda, 16, 30, cetim, .022, pai=L, sub=1)
    alca(-1); alca(1); esfera(.08, cetim, (0, -.085, .01), pai=L, esc=(.9, .8, 1.1))
    # ---------- cabide curto e grosso; as alças passam por cima da madeira
    zc = lambda x: 1.19 - .32 * abs(x) ** 1.35
    tubo([(x, 0, zc(x)) for x in (-.86, -.81, -.6, -.4, -.2, 0, .2, .4, .6, .81, .86)], .085, madeira, pai=g, raios=[.75, 1, 1, 1, 1.05, 1.15, 1.05, 1, 1, 1, .75])
    for s in (-1, 1):
        x0 = .41 * s; z0 = zc(x0)
        def al(u, v, s=s, x0=x0, z0=z0):   # dobra em U sobre o cabide, com caimento na frente e atrás
            t = 2 * u - 1; w = (v - .5) * (.31 + .05 * abs(t)); x = x0 + w; r = .125 + .008 * math.sin(20 * w)
            if abs(t) < .5: b = math.pi / 2 * t / .5; y, z = math.sin(b) * r, z0 + math.cos(b) * r
            else: q = (abs(t) - .5) / .5; y, z = math.copysign(r - .05 * q, t), z0 - .15 * q
            return (x, y, z - .3 * s * w * 1.0)
        superficie(al, 40, 8, tec, .045, pai=g, sub=1)
    torno([(0, 0), (.075, 0), (.085, .04), (.06, .08), (0, .08)], ouro, at=(0, 0, 1.25), pai=g, n=32)
    tubo([(0, 0, 1.24), (0, 0, 1.29), (.0, 0, 1.31)] + [(.12 * math.sin(R(t)), 0, 1.455 - .12 * math.cos(R(t))) for t in range(20, 265, 25)], .055, ouro, pai=g)

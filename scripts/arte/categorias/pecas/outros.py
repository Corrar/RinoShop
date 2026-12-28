from kit import *

def monta(cam):
    mira(cam, 13, 29); g = vazio(); rnd = random.Random(2)
    par = mat("#FFCB82", rough=.5, coat=.15, coat_rough=.3, sss=.05, bump=.04, bump_esc=20); parE = mat("#F7B765", rough=.5, coat=.15)
    coral = mat("#EE3419", rough=.32, coat=.5, coat_rough=.14, sss=.05); creme = mat("#FFE9C6", rough=.35, coat=.4, coat_rough=.15, sss=.1, sss_cor=(1, .8, .6))
    mad = mat("#B4602A", rough=.4, coat=.4, coat_rough=.15, cor2="#96481C", mancha=3); pedra = mat("#D99A62", rough=.55)
    W, D, H = 2.5, 1.35, 2.55; F = -D / 2
    # base e corpo
    caixa(W + .34, D + .6, .17, pedra, .07, at=(0, -.17, .085), pai=g)
    # paredes com vãos de verdade: porta e vitrine
    def arred(x0, z0, x1, z1, r, n=8, base=True):
        p = []
        for cx, cz, a0, q in ((x1 - r, z0 + r, -90, r), (x1 - r, z1 - r, 0, r), (x0 + r, z1 - r, 90, r), (x0 + r, z0 + r, 180, r)): p += [(cx + q * math.cos(R(a0 + 90 * i / n)), cz + q * math.sin(R(a0 + 90 * i / n))) for i in range(n + 1)]
        return p
    porta = arred(-1.02, .22, -.3, 1.78, .1); vit = arred(-.1, .62, 1.07, 1.78, .1)
    chapa(arred(-W / 2, .15, W / 2, H, .09), .16, par, .035, at=(0, F + .08, 0), pai=g, furos=(porta[::-1], vit[::-1]))
    caixa(.14, D - .12, H - .15, par, .05, at=(-W / 2 + .07, .06, (H + .15) / 2), pai=g); caixa(.14, D - .12, H - .15, par, .05, at=(W / 2 - .07, .06, (H + .15) / 2), pai=g); caixa(W - .02, .14, H - .15, par, .05, at=(0, D / 2 - .07, (H + .15) / 2), pai=g)
    # platibanda com topo em arco, friso creme e medalhão com sacolinha
    caixa(W + .1, D + .1, .2, creme, .07, at=(0, .03, H + .05), pai=g)
    def topo(e, z0):
        p = [(W / 2 + e, z0), (W / 2 + e, H + .38 + e)]; p += [(.62 + e + .1 * math.cos(R(a)) , H + .48 + e - .1 * math.sin(R(a))) for a in ()]
        c = [(.8 * math.cos(R(a)), H + .36 + .52 * math.sin(R(a))) for a in range(10, 171, 8)]; p += [(x * (1 + e / .8), z + e) for x, z in c]; return p + [(-W / 2 - e, H + .38 + e), (-W / 2 - e, z0)]
    chapa(topo(.1, H + .02), .2, creme, .06, at=(0, F + .13, 0), pai=g); chapa(topo(-.02, H + .02), .2, coral, .05, at=(0, F + .05, 0), pai=g)
    n = 48; circ = lambda r, z: [(r * math.cos(2 * math.pi * k / n), z + r * math.sin(2 * math.pi * k / n)) for k in range(n)]
    chapa(circ(.42, H + .45), .16, creme, .05, at=(0, F - .07, 0), pai=g)
    chapa([(-.25, H + .2), (.25, H + .2), (.205, H + .57), (-.205, H + .57)], .16, coral, .055, at=(0, F - .17, 0), pai=g, seg=6); tubo([(-.105, F - .19, H + .52), (-.115, F - .19, H + .8), (.115, F - .19, H + .8), (.105, F - .19, H + .52)], .036, coral, pai=g)
    # interior iluminado
    luz = mat("#FFC869", rough=.6, emit=.75); caixa(W - .3, .05, H - .3, luz, .01, at=(0, .1, H / 2 + .1), pai=g); caixa(W - .3, .7, .06, mat("#C98A4B", rough=.5), .01, at=(0, -.3, .2), pai=g)
    # produtos na vitrine
    caixa(1.3, .5, .1, mad, .03, at=(.48, -.36, .66), pai=g); y = -.42
    az = mat("#1FA08C", rough=.45, coat=.2, coat_rough=.25, emit=.3); am = mat("#FFB31F", rough=.45, coat=.2, coat_rough=.25, emit=.3); vm = mat("#F0402F", rough=.45, coat=.2, coat_rough=.25, emit=.3)
    caixa(.34, .26, .5, vm, .05, at=(.1, y, .96), pai=g); tubo([(.02, y - .1, 1.18), (.02, y - .1, 1.4), (.18, y - .1, 1.4), (.18, y - .1, 1.18)], .028, creme, pai=g)   # sacola
    torno([(0, 0), (.15, 0), (.18, .03), (.18, .42), (.13, .5), (0, .5)], am, n=48, at=(.485, y, .71), pai=g, sub=2); torno([(0, .48), (.14, .48), (.155, .5), (.155, .58), (.13, .61), (0, .61)], creme, n=48, at=(.485, y, .71), pai=g)   # pote
    caixa(.34, .26, .36, az, .04, at=(.87, y, .89), pai=g); caixa(.38, .3, .1, az, .035, at=(.87, y, 1.09), pai=g); caixa(.08, .31, .44, creme, .02, at=(.87, y, .93), pai=g)   # presente
    for q in (-1, 1): tubo([(.87, y - .05, 1.15), (.87 + q * .13, y - .05, 1.27), (.87 + q * .17, y - .05, 1.15), (.87, y - .05, 1.14)], .032, creme, pai=g)
    for x, e in ((.45, 13), (-.66, 9)):
        l = bpy.data.lights.new("i", "POINT"); l.energy = e; l.color = (1, .82, .55); l.shadow_soft_size = .12; lo = bpy.data.objects.new("i", l); bpy.context.collection.objects.link(lo); poe(lo, (x, F + .16, 1.7), pai=g)
    # vidros
    vid = mat("#E8F8FF", rough=.02, trans=1., ior=1.05, spec=.3)
    caixa(1.16, .02, 1.15, vid, .005, at=(.485, F + .07, 1.2), pai=g); caixa(.42, .02, .84, vid, .005, at=(-.66, F + .02, 1.25), pai=g)
    # molduras
    def moldura(c, e, m, y, esp=.13):
        x0, z0, x1, z1 = c; chapa(arred(x0 - e, z0 - e, x1 + e, z1 + e, .14), esp, m, .03, at=(0, y, 0), pai=g, furos=(arred(x0 + .035, z0 + .035, x1 - .035, z1 - .035, .08)[::-1],))
    moldura((-.1, .62, 1.07, 1.78), .06, creme, F - .01, .15); caixa(1.42, .2, .1, creme, .04, at=(.485, F - .08, .55), pai=g)
    verde = mat("#1F9E88", rough=.32, coat=.5, coat_rough=.12)
    # porta de madeira com vidro
    chapa(arred(-1.0, .19, -.32, 1.77, .09), .09, verde, .025, at=(0, F + .02, 0), pai=g, furos=(arred(-.87, .84, -.45, 1.67, .08)[::-1],)); caixa(.38, .04, .34, mat("#2BB79E", rough=.32, coat=.5), .03, at=(-.66, F - .03, .51), pai=g)
    esfera(.05, mat("#FFC23A", rough=.18, metal=.9), at=(-.42, F - .07, .72), pai=g, n=32); caixa(.86, .3, .1, creme, .04, at=(-.66, F - .16, .19), pai=g)
    brilho = mat("#FFFFFF", rough=.4, emit=.2); T = brilho.node_tree; tc = T.nodes.new("ShaderNodeTexCoord"); sp = T.nodes.new("ShaderNodeSeparateXYZ"); T.links.new(tc.outputs["Object"], sp.inputs[0]); ma = T.nodes.new("ShaderNodeMath"); ma.operation = "MULTIPLY_ADD"; T.links.new(sp.outputs[2], ma.inputs[0]); ma.inputs[1].default_value = -.5; T.links.new(sp.outputs[0], ma.inputs[2])
    rp = T.nodes.new("ShaderNodeValToRGB"); rp.color_ramp.interpolation = "EASE"; e = rp.color_ramp.elements; e[0].position, e[0].color = .2, (0, 0, 0, 1); e[1].position, e[1].color = .8, (0, 0, 0, 1); e.new(.5).color = (.05,) * 3 + (1,); mr = T.nodes.new("ShaderNodeMapRange"); mr.inputs[1].default_value = -.65; mr.inputs[2].default_value = .55; T.links.new(ma.outputs[0], mr.inputs[0]); T.links.new(mr.outputs[0], rp.inputs[0]); T.links.new(rp.outputs[0], T.nodes["Principled BSDF"].inputs["Alpha"])
    plano(1.12, 1.1, brilho, at=(.485, F + .05, 1.2), pai=g)   # reflexo largo e difuso no vidro
    # parede lateral: rodapé e janela com moldura e jardineira
    terr = mat("#E08A52", rough=.5, coat=.15); caixa(.08, D - .02, .32, terr, .03, at=(W / 2 + .01, .0, .31), pai=g)
    jl = vazio((W / 2, .12, 0), (0, 0, 90), g); jr = arred(-.33, .95, .33, 1.78, .1); luzj = mat("#FFD68C", rough=.25, coat=.6, emit=.35)
    chapa(jr, .05, luzj, .01, at=(0, -.01, 0), pai=jl); chapa(arred(-.4, .88, .4, 1.85, .13), .12, creme, .035, at=(0, -.03, 0), pai=jl, furos=(arred(-.28, 1.0, .28, 1.73, .07)[::-1],))
    caixa(.05, .07, .76, creme, .015, at=(0, -.03, 1.36), pai=jl); caixa(.6, .07, .05, creme, .015, at=(0, -.03, 1.38), pai=jl); caixa(.92, .22, .1, creme, .035, at=(0, -.09, .85), pai=jl)
    # toldo listrado: gomos em arco com barra de ondas
    N = 7; TW = W + .42; w = TW / N; y0, z0, y1, z1 = F - .02, 2.52, F - .66, 2.06
    for i in range(N):
        xa = -TW / 2 + i * w; m = coral if i % 2 == 0 else creme
        def gomo(u, v, xa=xa):
            x = xa + w * u; b = 1 - (2 * u - 1) ** 2
            if v < .7: t = v / .7; return (x, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t + .1 * math.sin(math.pi * t * .9) + .035 * b)
            t = (v - .7) / .3; q = (z1 + .1 * math.sin(math.pi * .9)); return (x, y1 - .03 * math.sin(t * math.pi) - .035 * b, q + .035 * b * (1 - t) - t * (.12 + .15 * math.sqrt(max(b, 0))))
        superficie(gomo, 16, 30, m, .045, pai=g, sub=1)
    for lx in (-1, 1):  # laterais do toldo
        pts = [(y0 + (y1 - y0) * k / 14, z0 + (z1 - z0) * k / 14 + .1 * math.sin(math.pi * k / 14 * .9)) for k in range(15)]; q = z1 + .1 * math.sin(math.pi * .9)
        chapa(pts + [(y1 - .02, q - .17), (y1 + .06, q - .2), (y0, q - .2)], .06, coral, .025, at=(lx * (TW / 2 - .022), 0, 0), rot=(0, 0, 90), pai=g)
    # vaso de planta
    v = vazio((1.2, F - .32, .0), pai=g, esc=.92); torno([(0, .17), (.17, .17), (.2, .2), (.25, .5), (.29, .52), (.3, .57), (.28, .61), (.24, .6), (.22, .54), (0, .53)], mat("#E8663C", rough=.45, coat=.2), pai=v, n=64)
    pl = mat("#4FB52B", rough=.4, coat=.25, sss=.2, sss_cor=(.4, 1, .2), cor2="#2F8F1E", mancha=2.5)
    def folha(u, vv):
        q = 2 * vv - 1; wd = .1 * math.sin(math.pi * u ** .85) ** .8 + .003; return (q * wd, .3 * math.sin(u * 1.5), .56 * u - .16 * u * u + .04 * q * q)
    for k in range(20): a = k * 137.5; e = 1.12 - .028 * k; poe(superficie(folha, 14, 6, pl, .018), (.05 * math.cos(R(a)), .05 * math.sin(R(a)), .52), (-22 + 2.6 * k, 0, a), v, e)

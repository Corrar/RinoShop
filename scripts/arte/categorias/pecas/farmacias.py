from kit import *
def capsula(g, at, rot, ma, mb, r=.4, L=.62, esc=1.):
    e = vazio(at, rot, g, esc); q = [(r * 1.035 * math.cos(R(a)), -L - r * 1.035 * math.sin(R(a))) for a in range(90, -1, -6)]
    torno([(0, q[0][1])] + q[1:] + [(r * 1.035, .1), (r * 1.03, .125), (r * 1.0, .135)], ma, 72, pai=e, sub=1)
    torno([(r, .05), (r, L)] + [(r * math.cos(R(a)), L + r * math.sin(R(a))) for a in range(6, 90, 6)] + [(0, L + r)], mb, 72, pai=e, sub=1)
def curvo(m, meio, lado, raio):
    """escurece de leve para os lados: a curvatura do rótulo aparece mesmo com luz chapada"""
    T = m.node_tree; N, L = T.nodes, T.links; co = N.new("ShaderNodeTexCoord"); s = N.new("ShaderNodeSeparateXYZ"); L.new(co.outputs["Object"], s.inputs[0]); mr = N.new("ShaderNodeMapRange"); mr.inputs[1].default_value, mr.inputs[2].default_value = -raio, raio; L.new(s.outputs[0], mr.inputs[0])
    r = N.new("ShaderNodeValToRGB"); r.color_ramp.interpolation = "EASE"; e = r.color_ramp.elements; e[0].color, e[1].color = lin(lado), lin(lado); a, b = e.new(.30), e.new(.62); a.color = b.color = lin(meio); L.new(mr.outputs[0], r.inputs[0]); L.new(r.outputs[0], N["Principled BSDF"].inputs["Base Color"]); return m
def monta(cam):
    mira(cam, 17); G = vazio(); g = vazio(rot=(0, -3, 0), pai=G); rnd = random.Random(4)
    amb = mat("#FFC684", rough=.03, trans=1., ior=1.15, emit=.03, coat=1., coat_rough=.03)
    verde = mat("#06B25F", rough=.25, coat=.8, sss=.1, sss_cor=(.2, 1, .5)); tampa = mat("#0AB765", rough=.3, coat=.55, coat_rough=.12, sss=.08, sss_cor=(.2, 1, .5))
    papel = curvo(mat("#FFFDF8", rough=.42, coat=.35, coat_rough=.2, sss=.05), "#FFFBF2", "#E2C19C", 1.03)
    coral = mat("#FF3F31", rough=.16, coat=1, coat_rough=.05, sss=.15, sss_cor=(1, .3, .2)); branco = mat("#FFF5E8", rough=.18, coat=1, coat_rough=.05, sss=.15, sss_cor=(1, .8, .6))
    # frasco com parede de verdade
    fora = [(0, 0), (.8, 0), (.92, .03), (.985, .1), (1, .2), (1, 1.75), (.985, 1.87), (.93, 1.98), (.84, 2.06), (.74, 2.11), (.69, 2.17), (.68, 2.4)]
    dentro = [(.62, 2.4), (.63, 2.15), (.72, 2.04), (.84, 1.96), (.93, 1.85), (.95, 1.74), (.95, .2), (.9, .1), (.8, .07), (0, .07)]
    torno(fora + dentro, amb, 96, pai=g, sub=1)
    # comprimidos dentro: três cores bem separadas, pastilhas grandes
    pil = [mat("#FFFFFF", rough=.35, emit=.55), mat("#E01B10", rough=.3, emit=.05), mat("#FFB000", rough=.3, emit=.1)]
    base = [torno([(0, -.09), (.15, -.085), (.225, -.05), (.24, 0), (.225, .05), (.15, .085), (0, .09)], m, n=28) for m in pil]
    for k in range(8):
        nk = 9 if k < 7 else 6
        for i in range(nk):
            a = i / nk * 6.283 + k * .35 - .3; r = .67 if k < 7 else .42; copia(base[(i + 2 * k) % 3], (r * math.cos(a), r * math.sin(a), .27 + k * .235), (rnd.uniform(35, 90), rnd.uniform(-35, 35), math.degrees(a) + 90 + rnd.uniform(-35, 35)), g)
    for b in base: bpy.data.objects.remove(b)
    # rótulo enrolado e cruz verde em relevo, curvada junto com o frasco
    z0, z1 = .34, 1.46
    torno([(1.004, z0), (1.022, z0), (1.026, z0 + .012), (1.026, z1 - .012), (1.022, z1), (1.004, z1)], papel, 128, pai=g, sub=0)
    for a, b in ((z0, z0 + .13), (z1 - .07, z1)): torno([(1.02, a), (1.03, a + .004), (1.033, a + .015), (1.033, b - .015), (1.03, b - .004), (1.02, b)], verde, 128, pai=g, sub=0)
    zc = (z0 + z1) / 2 + .05
    def cruz(X, Y, Z):
        r = np.hypot(X, Y); s = np.arctan2(X, -Y) * 1.03 + .03; z = Z - zc; q = .06
        def cx(a, b): dx, dz = np.abs(s) - a + q, np.abs(z) - b + q; return np.hypot(np.maximum(dx, 0), np.maximum(dz, 0)) + np.minimum(np.maximum(dx, dz), 0) - q
        d = np.minimum(cx(.40, .15), cx(.15, .40)); e = np.abs(r - 1.03) - .06; k = .04
        return np.hypot(np.maximum(d + k, 0), np.maximum(e + k, 0)) + np.minimum(np.maximum(d + k, e + k), 0) - k
    sdf(cruz, (-.65, -1.12, zc - .5), (.5, -.80, zc + .5), verde, 170, .8, pai=g)
    # tampa canelada
    def can(a, r, z): return (r + (.030 * math.cos(30 * a) if r > .8 and .06 < z < .44 else 0), z)
    torno([(.76, 0), (.86, 0), (.9, .03), (.905, .08), (.905, .3), (.9, .42), (.88, .49), (.82, .54), (.72, .56), (.66, .545), (.6, .54), (0, .54)], tampa, 240, at=(0, 0, 2.2), pai=g, sub=1, fn=can)
    # cápsula em pé, encostada no frasco: a ponta de baixo toca o chão (z = 0)
    r, L, t = .45, .50, 27; capsula(G, (1.33, -.72, r + L * math.cos(R(t)) + .01), (8, -t, 0), branco, coral, r, L)
    # comprimido grosso com sulco, apoiado na quina e escorado no frasco
    am = mat("#FFC814", rough=.28, coat=.6, coat_rough=.12, sss=.15, sss_cor=(1, .6, .15)); a, h, k = .47, .15, .08
    def comp(X, Y, Z):
        q = np.hypot(X, Y); w = np.abs(Z) - h - .05 * np.clip(1 - (q / a) ** 2, 0, 1); d = q - a; f = np.hypot(np.maximum(d + k, 0), np.maximum(w + k, 0)) + np.minimum(np.maximum(d + k, w + k), 0) - k
        return -smin(-f, np.hypot(X, (Z - h - .075) * .9) - .075, .03)
    e = vazio((-.80, -1.10, .44), (62, 0, -38), G); sdf(comp, (-.6, -.6, -.2), (.6, .6, .2), am, 150, 1., rot=(0, 0, 28), pai=e)

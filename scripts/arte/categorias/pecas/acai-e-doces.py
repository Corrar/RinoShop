from kit import *
Z0, H, CY = 1.02, 1.5, .16
def redemoinho(X, Y, Z, folga=0.):
    t = np.clip((Z - Z0) / H, 0, 1); x, y = X - .14 * t ** 3, Y - CY; r, a = np.hypot(x, y), np.arctan2(y, x)
    p = np.mod((Z - Z0) / .4 * (1 + .25 * t) - a / (2 * math.pi) + .3, 1); gomo = np.sqrt(np.clip(1 - (2 * p - 1) ** 2, 0, 1))
    raio = .9 * (1 - t) ** .74 + .2 * gomo * (1 - .55 * t) - .05 + .018 * (1 - t) * np.cos(11 * a + 5 * t)
    return np.maximum((r - raio) * .8, Z - Z0 - H * .97) - folga
def morango(pai, at, rot, esc=1.):
    """morango inteiro: covinhas de verdade com semente dentro, cálice de folhas"""
    g = vazio(at, rot, pai, esc); nu, nv = 150, 90; sem = []
    perfil = lambda v: (.5 * math.sin(math.pi * v) ** .62 * (.52 + .62 * v - .16 * v ** 4), -.62 + 1.12 * v - .07 * max(0, v - .85) / .15)
    n = 74
    for i in range(n):
        v = .1 + .8 * (i + .5) / n; v = .06 + .84 * ((i + .5) / n) ** .72; a = i * 2.39996; r, z = perfil(v); sem.append((r * math.cos(a), r * math.sin(a), z))
    S = np.array(sem); vs = []
    for j in range(nv + 1):
        for i in range(nu):
            a = 2 * math.pi * i / nu; r, z = perfil(min(max(j / nv, 1e-4), 1 - 1e-4)); p = np.array((r * math.cos(a), r * math.sin(a), z)); d = np.linalg.norm(S - p, axis=1).min()
            q = p - np.array((0, 0, -.05)); q = q / (np.linalg.norm(q) + 1e-9); vs.append(p - q * .03 * math.exp(-(d / .036) ** 2) + q * .006)
    fs = [(j * nu + i, j * nu + (i + 1) % nu, (j + 1) * nu + (i + 1) % nu, (j + 1) * nu + i) for j in range(nv) for i in range(nu)] + [tuple(range(nu)), tuple(range(nv * nu, nv * nu + nu))]
    malha(vs, fs, mat("", rough=.2, coat=.9, coat_rough=.06, sss=.25, sss_cor=(1, .15, .08), degrade=("#D90F1E", "#F2202A")), pai=g, angulo=180)
    s0 = esfera(1, mat("#FFD25A", rough=.35, coat=.4), n=12)
    for x, y, z in sem:
        N = Vector((x, y, z + .05)).normalized(); t = (Vector((0, 0, -1)) - N * N.dot(Vector((0, 0, -1)))).normalized(); m = Matrix((t.cross(N), N, t)).transposed(); c = copia(s0, Vector((x, y, z)) - N * .017, m.to_quaternion(), g); c.scale = (.013, .011, .023)
    bpy.data.objects.remove(s0)
    ver = mat("#4FA022", rough=.45, coat=.2, sss=.25, sss_cor=(.5, 1, .2), cor2="#3C8F1C", mancha=5)
    for k in range(9):
        L = (.34, .28, .36)[k % 3]; up = (.05, .13, .0)[k % 3]
        def f(u, v, L=L, up=up):
            w = .095 * math.sin(math.pi * min(1, u * .93 + .07)) ** .75 * (1 - .25 * u); q = (v - .5) * 2; return (.02 + L * u, q * w, .47 + .10 * u * (1 - u) * 4 * .5 - (.17 - up) * u ** 2.2 + .035 * q * q)
        superficie(f, 12, 6, ver, .016, rot=(0, 0, 40 * k + 8), pai=g)
    tubo([(0, 0, .44), (.01, 0, .56), (.05, .01, .66), (.11, .02, .72)], .038, ver, pai=g, raios=[1.3, 1, .95, 1.15]); return g
def mat_banana():
    m = mat("#FFE9A6", rough=.35, coat=.35, sss=.3, sss_cor=(1, .8, .35), bump=.12, bump_esc=14); T = m.node_tree; N, L = T.nodes, T.links
    co = N.new("ShaderNodeTexCoord"); s = N.new("ShaderNodeSeparateXYZ"); L.new(co.outputs["Object"], s.inputs[0]); c = N.new("ShaderNodeCombineXYZ"); L.new(s.outputs[0], c.inputs[0]); L.new(s.outputs[1], c.inputs[1])
    d = N.new("ShaderNodeVectorMath"); d.operation = "LENGTH"; L.new(c.outputs[0], d.inputs[0]); r = N.new("ShaderNodeValToRGB"); L.new(d.outputs["Value"], r.inputs[0]); e = r.color_ramp.elements
    e[0].position = 0; e[0].color = lin("#F3CC6A"); e[1].position = .40; e[1].color = lin("#F6CB52")
    for p, h in ((.10, "#F8DB88"), (.17, "#FFEFB8"), (.33, "#FFEBAC")): q = e.new(p); q.color = lin(h)
    L.new(r.outputs[0], N["Principled BSDF"].inputs["Base Color"]); return m
def monta(cam):
    mira(cam, 25); g = vazio(); rnd = random.Random(5)
    # tigela
    ext = mat("#CF8F52", rough=.42, coat=.35, coat_rough=.22, cor2="#A8662F", mancha=2.2, contraste=.7, sss=.04)
    for l in list(ext.node_tree.links):   # veio da madeira deitado
        if l.to_node.type == "TEX_NOISE" and l.to_socket.name == "Vector": mp = ext.node_tree.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (.7, .7, 6); o_, d_ = l.from_socket, l.to_socket; ext.node_tree.links.remove(l); ext.node_tree.links.new(o_, mp.inputs[0]); ext.node_tree.links.new(mp.outputs[0], d_); 
    torno([(0, .4), (.62, .4), (.64, .35), (.78, .35), (.81, .38), (.82, .45), (1.0, .54), (1.2, .72), (1.32, .94), (1.365, 1.1), (1.37, 1.16), (1.335, 1.195), (1.295, 1.19), (1.27, 1.14), (1.19, .85), (1.02, .62), (.8, .46), (0, .42)], ext, pai=g, sub=2, angulo=180)
    # açaí
    aca = mat("#701F66", rough=.5, coat=.14, coat_rough=.32, spec=.4, sss=.1, sss_cor=(.9, .15, .5), cor2="#4C1449", mancha=2., contraste=.9, bump=.22, bump_esc=16)
    def massa(X, Y, Z): return smin(redemoinho(X, Y, Z), np.maximum(np.hypot(X, Y) - .99 - .68 * np.clip(Z - .72, 0, .6), np.abs(Z - .85 - .09 * (1 - np.hypot(X, Y) ** 2 / 1.5)) - .2), .1)
    ob = sdf(massa, (-1.25, -1.25, .6), (1.25, 1.25, 2.6), aca, 170, .9, pai=g)
    # fio de leite condensado: ziguezague que abraça o redemoinho (projetado na superfície, em direção ao eixo)
    lc = mat("#FFEBBE", rough=.26, coat=.55, coat_rough=.14, sss=.25, sss_cor=(1, .75, .4))
    gotas = [(-150, .55, 9), (-110, .9, 9.5), (-82, .3, 7), (-52, .66, 11), (-20, .4, 8), (15, .4, 12), (60, .7, 12), (110, .5, 14), (165, .75, 12)]
    def calda(X, Y, Z):   # cobertura derramada do topo: escorridos de larguras e comprimentos diferentes, com a ponta mais gorda
        a = np.degrees(np.arctan2(Y - CY, X - .1)); lim = np.full_like(X, 2.33) + .03 * np.sin(np.radians(3 * a)); gordo = np.zeros_like(X)
        for c, comp, l in gotas:
            d = np.abs((a - c + 180) % 360 - 180) / l; lim = lim - comp * np.clip(1 - d ** 2.4, 0, 1) ** .55; gordo = gordo + .028 * np.exp(-(d / .8) ** 2) * np.exp(-((Z - (2.41 - comp)) / .1) ** 2)
        return -smin(-(redemoinho(X, Y, Z) - .045 - gordo), -(lim - Z) * .5, .06)
    sdf(calda, (-1.05, -.95, 1.05), (1.15, 1.25, 2.62), lc, 190, 1.3, pai=g)
    # banana
    mb = mat_banana(); ms = mat("#A0713A", rough=.6)
    def rodela(at, rot, k):
        e = vazio(at, rot, g, .92 + .05 * math.sin(k * 2)); fn = lambda a, r, z: (r * (1 + .045 * math.sin(2 * a + k) + .03 * math.sin(3 * a + 2 * k) + .012 * math.sin(7 * a + k)), z + (.012 * math.cos(3 * a + k) * max(0, 1 - abs(r - .1) / .1) * min(1, r / .09) if z > 0 else 0))
        torno([(0, -.075), (.34, -.075), (.385, -.045), (.395, 0), (.385, .045), (.355, .07), (.32, .076), (.24, .07), (.18, .072), (.145, .06), (.09, .05), (.04, .056), (0, .058)], mb, n=64, sub=1, angulo=180, pai=e, fn=fn)
        for j in range(6): a = j * math.pi / 3 + rnd.uniform(-.2, .2) + k; r = .1 + .02 * math.cos(3 * a) + rnd.uniform(-.012, .012); esfera(1, ms, (r * math.cos(a), r * math.sin(a), .052), (0, 0, math.degrees(a)), e, (.022, .0115, .009), 10)
    rodela((-.95, -.36, 1.3), (42, -34, 0), .4); rodela((-.62, -.66, 1.28), (52, -20, 10), 2.1); rodela((-.2, -.86, 1.27), (58, -4, 20), 4.4)
    morango(g, (.66, -.62, 1.55), (20, 20, 10), 1.02)
    # granola
    gr = [mat(c, rough=.5, coat=.25, cor2=d, mancha=6, bump=.5, bump_esc=14, sss=.05) for c, d in (("#E0A04A", "#B9702A"), ("#F0C178", "#CF8E3F"), ("#A8602A", "#7E4219"))]; base = [relevo(esfera(.1, m, n=20), .07, .12, 2, i, 1) for i, m in enumerate(gr)]
    bpy.context.view_layer.update(); ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); pts = []
    for _ in range(900):
        a = rnd.uniform(0, 2 * math.pi); r = rnd.uniform(.86, 1.17); x, y = r * math.cos(a), r * math.sin(a); ok, q, n, _i = ev.ray_cast(Vector((x, y, 4)), Vector((0, 0, -1)))
        if ok and q.z < 1.35 and all((q - w).length > .115 for w in pts): pts.append(q); c = copia(rnd.choice(base), q + Vector((0, 0, .035)), (rnd.uniform(0, 360), rnd.uniform(0, 360), rnd.uniform(0, 360)), g); s = rnd.uniform(.75, 1.2); c.scale = (s * 1.15, s * .95, s * .7)
    for b in base: bpy.data.objects.remove(b)

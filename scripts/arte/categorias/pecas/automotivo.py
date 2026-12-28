from kit import *
def smax(a, b, k): return -smin(-a, -b, k)
def poli(u, v, pts, raio=0.):
    """distância a polígono convexo com cantos arredondados"""
    d = None; n = len(pts); cx, cy = sum(p[0] for p in pts) / n, sum(p[1] for p in pts) / n
    for (a, b), (c, e) in zip(pts, pts[1:] + pts[:1]):
        nx, ny = e - b, a - c; l = math.hypot(nx, ny); nx, ny = nx / l, ny / l
        if (cx - a) * nx + (cy - b) * ny > 0: nx, ny = -nx, -ny
        q = (u - a) * nx + (v - b) * ny; d = q if d is None else (smax(d, q, raio) if raio else np.maximum(d, q))
    return d
def suave(y, *p):
    from scipy.interpolate import PchipInterpolator; p = np.array(p); return PchipInterpolator(p[:, 0], p[:, 1])(np.clip(y, p[0, 0], p[-1, 0])).astype(np.float32)
RO, YR, ZR = .47, .715, .47
def casco(X, Y, Z):
    """volume cheio do carro, curto e alto, sem recortes"""
    x = np.abs(X); Yc = Y / .92
    topo = suave(Yc, (-1.45, .98), (-1.15, 1.06), (-.6, 1.13), (0, 1.14), (.9, 1.12), (1.45, 1.06)) - .07 * (x / .85) ** 2
    lat = suave(Z, (.15, .80), (.4, .88), (.7, .91), (.98, .87), (1.16, .80)) - .06 * (np.abs(Yc) / 1.4) ** 4
    f = smax((Z - topo) * .96, x - lat, .26); f = smax(f, .22 - Z, .2); f = smax(f, -(Yc + 1.42 - .20 * (x / .88) ** 3 - .09 * ((Z - .5) / .4) ** 2), .24); f = smax(f, Yc - 1.4 + .16 * (x / .88) ** 2.4 + .08 * ((Z - .6) / .4) ** 2, .26)
    f0 = f
    c = smax(Z - 1.90 + .10 * (x / .7) ** 2 + .07 * ((Yc - .35) / .8) ** 2, x - (.83 - .21 * np.clip(Z - 1.0, -1, 1)), .22)
    n = math.hypot(.72, .46); c = smax(c, -((Yc + .74 - .10 * (x / .7) ** 2) * .72 - (Z - 1.0) * .46) / n, .18); c = smax(c, ((Yc - 1.34 + .08 * (x / .7) ** 2) * .62 + (Z - 1.0) * .16) / math.hypot(.62, .16), .2)
    c = np.maximum(c, .75 - Z); f = smin(f, c, .09)
    for s in (-1, 1): q = smax(np.hypot(Y - s * YR, Z - ZR) - .62, x - .955, .09); q = smax(np.maximum(q, .5 - x), .27 - Z, .08); f = smin(f, q, .06)
    pc = np.maximum(np.hypot(f0 - .0, Z - .345) - .085, np.minimum(np.abs(Y) * -1 + .98, 9)); f = smin(f, pc, .05)
    return f
def arcos(X, Y, Z):
    x = np.abs(X); return np.minimum(*[np.maximum(np.hypot(Y - s * YR, Z - ZR) - .535, .5 - x) for s in (-1, 1)])
V1 = [(-.33, 1.19), (.25, 1.19), (.25, 1.70), (-.07, 1.70)]; V2 = [(.37, 1.19), (.95, 1.20), (.84, 1.66), (.37, 1.70)]
def vidros(X, Y, Z):
    x = np.abs(X); l = np.maximum(np.minimum(poli(Y, Z, V1, .1), poli(Y, Z, V2, .1)), .45 - x); f = np.maximum(poli(X, Z, [(-.68, 1.19), (.68, 1.19), (.55, 1.73), (-.55, 1.73)], .11), Y - .1 + 0 * x); t = np.maximum(poli(X, Z, [(-.55, 1.22), (.55, 1.22), (.47, 1.66), (-.47, 1.66)], .1), .75 - Y); return np.minimum(np.minimum(l, f), t)
def sup(a, b, w, h, k=3.2): return ((np.abs(a) / w) ** k + (np.abs(b) / h) ** k) ** (1 / k) * min(w, h) - min(w, h)
def grade(X, Y, Z): return np.maximum(sup(X, Z - .52, .36, .10, 3), Y + .6)
PORTA = [(-.25, .42), (.33, .42), (.33, 1.9), (-.30, 1.9)]
def vaos(X, Y, Z):
    """sulcos: porta e capô"""
    x = np.abs(X); a = np.maximum(np.abs(poli(Y, Z, PORTA, .14)), np.maximum(.5 - x, Z - 1.13)); b = np.maximum(np.abs(x - (.60 + .10 * (Y + .7))), np.maximum(Y + .70, .98 - Z)); return np.minimum(a, b)
def luzes():
    """caixas de luz compridas para o reflexo do verniz e um contorno baixo para o fundo escuro"""
    for at, sx, sy, w, giro in (((-1.5, 6.5, 5.2), 7, .7, 190, 0), ((7.5, .8, 1.3), 5, .5, 110, 0), ((5.5, -3.2, -2.2), 4, 1.2, 80, 0), ((-4.5, -4.5, -1.8), 4, 1.5, 150, 0)):
        l = bpy.data.lights.new("l", "AREA"); l.shape = "RECTANGLE"; l.size = sx; l.size_y = sy; l.energy = w; o = bpy.data.objects.new("l", l); bpy.context.scene.collection.objects.link(o); o.location = at; o.rotation_euler = (-Vector(at)).to_track_quat("-Z", "Y").to_euler()
def vidro_claro():
    """vidro: metade transparente azulado, metade reflexo, para o interior aparecer de leve"""
    m = mat("#6FB6DC", .06, 1, .02); T = m.node_tree; N, L = T.nodes, T.links; b = N["Principled BSDF"]; tr = N.new("ShaderNodeBsdfTransparent"); tr.inputs[0].default_value = lin("#D8F1FF"); mx = N.new("ShaderNodeMixShader"); out = N["Material Output"]
    co = N.new("ShaderNodeTexCoord"); s = N.new("ShaderNodeSeparateXYZ"); L.new(co.outputs["Object"], s.inputs[0]); mr = N.new("ShaderNodeMapRange"); mr.inputs[1].default_value, mr.inputs[2].default_value, mr.inputs[3].default_value, mr.inputs[4].default_value = 1.2, 1.7, .16, .55
    L.new(s.outputs[2], mr.inputs[0]); L.new(mr.outputs[0], mx.inputs[0]); L.new(tr.outputs[0], mx.inputs[1]); L.new(b.outputs[0], mx.inputs[2]); L.new(mx.outputs[0], out.inputs[0]); return m
def monta(cam):
    mira(cam, 19); g = vazio(rot=(0, 0, -33)); luzes()
    cor = mat("#DB1400", rough=.36, coat=.75, coat_rough=.04, spec=.35); esc = mat("#3B3D46", rough=.5); bor = mat("#565963", rough=.62, spec=.6, bump=.04, bump_esc=30); met = mat("#EDF0F4", rough=.24, metal=.85, coat=.4); prata = mat("#EFF1F5", rough=.3, metal=.6, coat=.5)
    creme = mat("#FFE9C8", rough=.4, coat=.4); borr = mat("#5A5C66", rough=.55, coat=.15)
    lo, hi, n = (-1.05, -1.45, .14), (1.05, 1.42, 1.98), 290; mem = {}
    def F(X, Y, Z):
        k = (X.shape, float(X.flat[0]), float(Y.flat[0]), float(Z.flat[0]), float(Z.flat[-1]))
        if k not in mem: mem[k] = casco(X.astype(np.float32), Y.astype(np.float32), Z.astype(np.float32))
        return mem[k]
    def corpo(X, Y, Z):
        f = F(X, Y, Z); d = smax(f, -arcos(X, Y, Z), .035); v = vidros(X, Y, Z)
        d = np.maximum(d, -np.maximum(grade(X, Y, Z), -(f + .07)))
        d = smax(d, -(np.hypot(f, vaos(X, Y, Z)) - .030), .016)     # sulco macio na própria lataria
        oco = np.maximum(f + .085, 1.0 - Z); return np.maximum(np.maximum(d, -oco), -v)   # cabine oca e janelas abertas
    sdf(corpo, lo, hi, cor, n, .8, pai=g)
    # borracha arredondada em volta dos vidros e vidro fino para dentro
    sdf(lambda X, Y, Z: np.maximum(np.hypot(F(X, Y, Z) + .004, vidros(X, Y, Z) + .004) - .021, 1.05 - Z), lo, hi, borr, n, .7, pai=g)
    vid = vidro_claro(); sdf(lambda X, Y, Z: np.maximum(np.maximum(np.abs(F(X, Y, Z) + .028) - .010, vidros(X, Y, Z) - .01), 1.05 - Z), lo, hi, vid, n, .5, pai=g)
    # interior insinuado: piso, bancos e volante
    ban = mat("#F0B777", rough=.6); caixa(1.45, 1.9, .06, mat("#6B4A3E", rough=.8), .02, (0, .25, 1.02), pai=g)
    for s in (-1, 1): caixa(.44, .16, .50, ban, .075, (s * .31, .22, 1.28), (-10, 0, 0), g); caixa(.24, .11, .15, ban, .05, (s * .31, .27, 1.58), (-8, 0, 0), g)
    caixa(1.1, .16, .44, ban, .07, (0, .92, 1.26), (-10, 0, 0), g); w = np.linspace(0, 2 * math.pi, 24, endpoint=False); tubo([(.17 * math.cos(a), 0, .17 * math.sin(a)) for a in w], .025, borr, (.31, -.22, 1.28), (-25, 0, 0), g, fecha=True)
    # saia fina de borracha, recuada para baixo da lataria
    sdf(lambda X, Y, Z: smax(smax(F(X, Y, Z) + .02, np.abs(Z - .25) - .07, .05), -arcos(X, Y, Z), .02), lo, (1.05, 1.42, .6), borr, 220, .9, pai=g)
    # grade com frisos
    sdf(lambda X, Y, Z: np.maximum(np.maximum(F(X, Y, Z) + .045, grade(X, Y, Z)), -(F(X, Y, Z) + .09)), (-.6, -1.4, .3), (.6, -.9, .74), esc, 150, .7, pai=g)
    sdf(lambda X, Y, Z: np.hypot(F(X, Y, Z), grade(X, Y, Z)) - .022, (-.6, -1.4, .3), (.6, -.9, .74), met, 170, .7, pai=g)
    for k in (-.5, .5): sdf(lambda X, Y, Z: np.maximum(np.hypot(F(X, Y, Z) + .02, Z - .52 - k * .07) - .016, grade(X, Y, Z)), (-.6, -1.4, .3), (.6, -.9, .74), met, 170, .7, pai=g)
    # faróis redondos: aro liso, refletor fundo, lâmpada e lente com brilho
    refl = mat("#FFD98C", rough=.4, metal=.2, emit=.12, coat=.4); lamp = mat("#FFFBEA", rough=.2, emit=1.); lente = mat("#FFFFFF", .02, 1, .01); T = lente.node_tree; tr = T.nodes.new("ShaderNodeBsdfTransparent"); mx = T.nodes.new("ShaderNodeMixShader"); fr = T.nodes.new("ShaderNodeFresnel"); fr.inputs[0].default_value = 1.6
    gl = T.nodes.new("ShaderNodeBsdfGlossy"); gl.inputs["Roughness"].default_value = .04; T.links.new(fr.outputs[0], mx.inputs[0]); T.links.new(tr.outputs[0], mx.inputs[1]); T.links.new(gl.outputs[0], mx.inputs[2]); T.links.new(mx.outputs[0], T.nodes["Material Output"].inputs[0])
    for s in (-1, 1):
        f = vazio((s * .565, -1.285, .86), (90 - 10, 0, s * 12), g)
        torno([(0, -.3), (.2, -.3), (.235, -.1), (.235, .08), (.225, .11)], cor, pai=f)
        torno([(.225, .06), (.248, .075), (.252, .105), (.24, .135), (.215, .145), (.193, .135), (.186, .10), (.186, .06)], met, pai=f)
        torno([(0, .0), (.05, .003), (.11, .025), (.155, .06), (.19, .11)], refl, pai=f); esfera(.062, lamp, (0, 0, .05), pai=f)
        torno([(.188, .115), (.17, .145), (.12, .175), (.06, .19), (0, .194)], lente, pai=f)
        caixa(.17, .05, .075, mat("#FF9A1E", rough=.15, coat=1, emit=.2), .03, (s * .60, -1.325, .575), (0, 0, s * 14), g)
    # rodas
    for s in (1, -1):
        for y in (-YR, YR):
            w = vazio((s * .79, y, RO), (0, 90 * s, 0), g); h = .16; r = RO; a = .30
            torno([(a, -h * .8), (a * 1.05, -h), (r * .84, -h * 1.08), (r * .96, -h * .88), (r, -h * .5), (r, -h * .30), (r * .96, -h * .24), (r * .96, h * .24), (r, h * .30), (r, h * .5), (r * .96, h * .88), (r * .84, h * 1.08), (a * 1.05, h), (a, h * .8), (a * .95, 0), (a, -h * .8)], bor, 96, pai=w, sub=1)
            torno([(0, .0), (a, .0)], esc, 48, pai=w, sub=0); torno([(a * .88, 0), (a * .90, h * .8), (a * .96, h * 1.0), (a * 1.05, h * 1.05), (a * 1.08, h * .9)], prata, 72, pai=w)
            fr = []
            for i in range(5):
                b = 2 * math.pi * i / 5 + .3; F2 = []
                for t in np.linspace(-1, 1, 9): F2.append((a * .82 * math.cos(b + t * .40), a * .82 * math.sin(b + t * .40)))
                for t in np.linspace(1, -1, 7): F2.append((a * .42 * math.cos(b + t * .24), a * .42 * math.sin(b + t * .24)))
                fr.append(F2)
            chapa([(a * .95 * math.cos(2 * math.pi * i / 72), a * .95 * math.sin(2 * math.pi * i / 72)) for i in range(72)], .07, prata, .024, (0, 0, h * .62), (90, 0, 0), w, fr); torno([(.085, 0), (.085, .04), (.065, .06), (0, .068)], cor, 32, (0, 0, h * .75), pai=w)
            torno([(.53, -.29), (.53, .1)], esc, 64, pai=w, sub=0); torno([(0, -.225), (.53, -.225)], esc, 48, pai=w, sub=0)
    # retrovisores e maçanetas
    for s in (1, -1):
        e = vazio((s * .955, -.40, 1.24), (0, 0, s * 10), g); esfera(1, cor, pai=e, esc=(.135, .085, .115)); tubo([(s * .78, -.36, 1.14), (s * .88, -.38, 1.17), (s * .92, -.39, 1.21)], .05, cor, pai=g)
        tubo([(s * .875, .08, .96), (s * .905, .16, .965), (s * .875, .24, .96)], .026, met, pai=g)

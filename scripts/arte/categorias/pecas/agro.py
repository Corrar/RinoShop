from kit import *
def rret(w, h, r, n=8):
    """retângulo arredondado centrado, anti-horário"""
    r = min(r, w / 2 - 1e-4, h / 2 - 1e-4); P = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(n + 1): a = R(a0 + 90 * i / n); P.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return P
def loft(sec, material, r=.12, ponta=(.1, .1), pai=None, at=(0, 0, 0), rot=(0, 0, 0), ny=24, topo=0.):
    """corpo ao longo de Y: sec = [(y, largura, z0, z1), ...] interpolado; pontas arredondadas; topo = barriga do teto"""
    S = np.array(sec, float); y0, y1 = S[0, 0], S[-1, 0]; R0, R1 = ponta; ys = [y0 + R0 * (1 - math.cos(R(90 * i / 7))) for i in range(8)] + list(np.linspace(y0 + R0, y1 - R1, ny))[1:-1] + [y1 - R1 * (1 - math.cos(R(90 * i / 7))) for i in range(7, -1, -1)]
    vs, fs = [], []; m = 36
    for y in ys:
        w, a, b = (np.interp(y, S[:, 0], S[:, k]) for k in (1, 2, 3)); e = 0
        if y < y0 + R0: e = R0 - math.sqrt(max(0, R0 ** 2 - (y0 + R0 - y) ** 2))
        if y > y1 - R1: e = R1 - math.sqrt(max(0, R1 ** 2 - (y - y1 + R1) ** 2))
        for x, z in rret(w - 2 * e, b - a - 2 * e, max(r - e * .6, .01)): vs.append((x, y, (a + b) / 2 + z + (topo * (1 - (2 * x / w) ** 2) if z > 0 else 0)))
    for i in range(len(ys) - 1):
        for j in range(m): fs.append((i * m + j, i * m + (j + 1) % m, (i + 1) * m + (j + 1) % m, (i + 1) * m + j))
    fs += [tuple(range(m)), tuple(range((len(ys) - 1) * m, len(ys) * m))]
    return malha(vs, fs, material, at, rot, pai, angulo=50)

def vidro(baixo, alto, brilho, z0, z1, faixas):
    """vidro pintado: degradê pela altura e faixas diagonais de reflexo (coordenada do objeto)"""
    m = mat("#ffffff", .05, 1, .02); T = m.node_tree; N, L = T.nodes, T.links; co = N.new("ShaderNodeTexCoord"); s = N.new("ShaderNodeSeparateXYZ"); L.new(co.outputs["Object"], s.inputs[0])
    def conta(op, a, b): n = N.new("ShaderNodeMath"); n.operation = op; [L.new(x, n.inputs[i]) if hasattr(x, "links") else setattr(n.inputs[i], "default_value", x) for i, x in enumerate((a, b))]; return n.outputs[0]
    def rampa(x, pts): n = N.new("ShaderNodeValToRGB"); e = n.color_ramp.elements; e[0].position, e[1].position = pts[0][0], pts[-1][0]; e[0].color, e[1].color = pts[0][1], pts[-1][1]; [setattr(e.new(q), "color", c) for q, c in pts[1:-1]]; L.new(x, n.inputs[0]); return n.outputs[0]
    base = rampa(conta("DIVIDE", conta("SUBTRACT", s.outputs[2], z0), z1 - z0), [(0, lin(baixo)), (1, lin(alto))]); d = conta("ADD", conta("ADD", s.outputs[0], s.outputs[1]), conta("MULTIPLY", s.outputs[2], -.55)); d = conta("DIVIDE", conta("ADD", d, 3), 6)
    pts = [(0, (0, 0, 0, 1))]
    for c, l in faixas: c = (c + 3) / 6; l /= 12; pts += [(c - l - .002, (0, 0, 0, 1)), (c - l, (.75,) * 3 + (1,)), (c + l, (.75,) * 3 + (1,)), (c + l + .002, (0, 0, 0, 1))]
    f = rampa(d, pts + [(1, (0, 0, 0, 1))]); x = N.new("ShaderNodeMix"); x.data_type = "RGBA"; L.new(f, x.inputs[0]); L.new(base, x.inputs[6]); x.inputs[7].default_value = lin(brilho); L.new(x.outputs[2], N["Principled BSDF"].inputs["Base Color"]); return m
def roda(rr, w, m, pai, at, lado, garras, raio_aro, giro=0):
    """roda de trator: pneu com garras em V, aro prato fundo, cubo e parafusos; lado +1 mostra a face para +X"""
    bor, aro, esc, met, cb = m; g = vazio(at, (0, 90 * lado, 0), pai); g2 = vazio((0, 0, 0), (0, 0, giro), g); h = w / 2; a = raio_aro
    torno([(a * .96, -h * .8), (a * 1.08, -h * .93), (rr * .82, -h), (rr * .93, -h * .93), (rr * .985, -h * .72), (rr, -h * .35), (rr, h * .35), (rr * .985, h * .72), (rr * .93, h * .93), (rr * .82, h), (a * 1.08, h * .93), (a * .96, h * .8), (a * .9, h * .4), (a * .9, -h * .4), (a * .96, -h * .8)], bor, 96, pai=g2, sub=1)
    alt = .085 * rr; pr = [(.02, rr), (.4, rr), (.74, rr * .985), (.95, rr * .93), (1.03, rr * .84), (1.03, rr * .76)]; vs, fs = [], []; th = math.pi / garras * .47
    for i, (x, q) in enumerate(pr):
        nx = [0, 0, .25, .8, 1, 1][i]; nr = math.sqrt(1 - nx * nx * .98); af = .36 * min(x, 1.) ** 1.1; hh = alt * [1, 1, 1, .9, .55, .1][i]; t2 = th * (1.05 if i < 4 else .9)
        for da, k in ((-t2, -.03), (-t2 * .72, hh), (t2 * .72, hh), (t2, -.03)): A = af + da; vs.append(((q + nr * k) * math.cos(A), (q + nr * k) * math.sin(A), x * h + nx * k))
    for i in range(len(pr) - 1): fs += [(i * 4 + j, i * 4 + (j + 1) % 4, i * 4 + 4 + (j + 1) % 4, i * 4 + 4 + j) for j in range(4)]
    n4 = (len(pr) - 1) * 4; fs += [(0, 1, 2, 3), (n4, n4 + 1, n4 + 2, n4 + 3)]
    for s in (1, -1):
        o = malha([(x, y, z * s) for x, y, z in vs], fs, bor, pai=g2, chanfro=.018 * rr, seg=2)
        for i in range(garras): copia(o, (0, 0, 0), (0, 0, 360 / garras * (i + (0 if s > 0 else .5))), g2)
        bpy.data.objects.remove(o)
    torno([(0, h * .1), (a * .3, h * .1), (a * .52, h * .16), (a * .68, h * .34), (a * .8, h * .66), (a * .88, h * .74), (a * .93, h * .8), (a * .97, h * .95), (a * 1.03, h * .97), (a * 1.05, h * .9), (a * 1.0, h * .7)], aro, 72, pai=g2, sub=1)
    torno([(0, -h * .5), (a * .9, -h * .5)], esc, 48, pai=g2, sub=0)
    torno([(a * .3, 0), (a * .3, h * .3), (a * .26, h * .42), (a * .16, h * .46), (a * .15, h * .62), (a * .12, h * .68), (0, h * .69)], cb, 48, pai=g2, sub=1)
    return g

def luz(at, tam, forca, c=(1, 1, 1)):
    """rebatedor extra desta peça: enche a parte de baixo e contorna os pneus"""
    l = bpy.data.lights.new("l", "AREA"); l.shape = "DISK"; l.size = tam; l.energy = forca; l.color = c; o = bpy.data.objects.new("l", l); bpy.context.scene.collection.objects.link(o); o.location = at; o.rotation_euler = (-Vector(at)).to_track_quat("-Z", "Y").to_euler()
def monta(cam):
    luz((-1.5, -7, -1.2), 4, 105, (1, .97, .92)); luz((5.5, 1.5, 3.5), 2.5, 150)
    mira(cam, 16); g = vazio(rot=(0, 0, -40)); cor = mat("#EE3F2B", rough=.32, coat=.5, coat_rough=.18, spec=.4); creme = mat("#FFE9C4", rough=.36, coat=.4, coat_rough=.18); amar = mat("#FFE0AE", rough=.45, coat=.2, coat_rough=.3, spec=.3); bor = mat("#4B4D54", rough=.62, spec=.5, bump=.05, bump_esc=30); esc = mat("#5A616C", rough=.5); met = mat("#C9CDD3", rough=.22, metal=1.)
    vid = vidro("#0B4A78", "#3FA6DE", "#A9E2FA", 1.6, 2.4, [(-1.1, .22), (.25, .2)]); farol = mat("#FFF3C9", rough=.12, coat=1, emit=.55); amb = mat("#FFA51E", rough=.15, coat=1, emit=.25, sss=.2)
    M = (bor, amar, esc, met, creme)
    for s in (1, -1): roda(.95, .62, M, g, (s * .93, .62, .95), s, 12, .52, 8); roda(.58, .42, M, g, (s * .74, -1.02, .58), s, 11, .32, 5)
    # chassi, eixos, contrapeso
    loft([(-1.28, .5, .5, .95), (.9, .6, .55, 1.05)], esc, .08, (.06, .06), g); tubo([(-.7, -1.02, .58), (0, -1.02, .6), (.7, -1.02, .58)], .09, esc, pai=g); tubo([(-.9, .62, .95), (0, .62, .95), (.9, .62, .95)], .15, esc, pai=g)
    loft([(-1.66, .7, .54, .86), (-1.2, .7, .54, .86)], creme, .07, (.07, .05), g)
    # capô
    loft([(-1.5, .8, .86, 1.5), (-1.1, .86, .84, 1.6), (.05, .96, .84, 1.7)], cor, .2, (.16, .02), g, topo=.05)
    # grade e faróis
    chapa(rret(.5, .42, .1), .06, esc, .02, at=(0, -1.5, 1.13), pai=g)
    for i in range(3): tubo([(-.19, 0, 0), (0, -.012, 0), (.19, 0, 0)], .028, met, at=(0, -1.535, 1.02 + .11 * i), pai=g)
    for s in (1, -1):
        q = vazio((s * .3, -1.44, 1.42), (90, 0, 0), g); torno([(0, 0), (.12, 0), (.135, .03), (.135, .1), (.12, .12), (.105, .1)], met, 40, pai=q); torno([(.112, .08), (.1, .115), (.06, .135), (0, .142)], farol, 40, pai=q)
        # respiros e friso lateral do capô
        for i in range(3): caixa(.05, .09, .25, esc, .02, (s * (.428 + .01 * i), -.94 + .18 * i, 1.19), (12, 0, 0), g)
        superficie(lambda u, v, s=s: (s * (.408 + .078 * u + .006), -1.36 + 1.3 * u, 1.42 + .075 * u + .085 * (v - .5)), 24, 4, creme, .02, pai=g, sub=1)
    # cabine
    y0, y1 = .0, 1.12; zb, zt = 1.0, 2.42; loft([(y0, 1.08, zb, 1.62), (y1, 1.14, zb, 1.62)], cor, .12, (.08, .08), g)
    loft([(y0 + .06, .98, 1.5, zt), (y1 - .06, 1.02, 1.5, zt)], vid, .1, (.06, .06), g)
    for s in (1, -1):
        for y, l in ((y0 + .03, 0), (y1 - .05, 0), (.62, 0)): tubo([(s * .515, y, 1.55), (s * .52, y, 2.0), (s * .5, y + (.03 if y < .1 else 0), 2.45)], .05 if y != .62 else .03, cor, pai=g)
    tubo([(-.5, y0 + .03, 1.62), (0, y0 + .01, 1.62), (.5, y0 + .03, 1.62)], .04, cor, pai=g)
    chapa(rret(1.26, 1.44, .2), .15, creme, .07, at=(0, (y0 + y1) / 2 - .04, zt + .05), rot=(90, 0, 0), pai=g, seg=6); chapa(rret(.98, 1.14, .16), .1, creme, .045, at=(0, (y0 + y1) / 2 - .03, zt + .135), rot=(90, 0, 0), pai=g, seg=6)
    # para-lamas
    for s in (1, -1):
        def pl(u, v, s=s): a = R(24 + 128 * u); q = 1.1; x = .52 + .72 * v; q -= .10 * max(0, (v - .82) / .18) ** 2; return (s * x, .62 - q * math.cos(a), .95 + q * math.sin(a))
        superficie(pl, 40, 14, cor, .055, pai=g, sub=1)
    # escapamento, giroflex, retrovisores
    X, Y = .24, -.62; tubo([(X, Y, 1.55), (X, Y, 1.8)], .07, esc, pai=g); torno([(0, 0), (.09, 0), (.135, .04), (.135, .46), (.09, .5), (.05, .51)], met, 40, (X, Y, 1.74), pai=g); tubo([(X, Y, 2.2), (X, Y, 2.42), (X, Y - .01, 2.56), (X, Y - .12, 2.68)], .075, met, pai=g); esfera(.062, esc, (X, Y - .115, 2.675), pai=g, n=20)
    # volante e banco atrás do vidro ficam no reflexo; degrau da porta
    for s in (1,): caixa(.2, .34, .05, esc, .022, (.66, -.28, .82), pai=g); caixa(.2, .34, .05, esc, .022, (.68, -.28, .56), pai=g); [tubo([(.6, -.28 + d, .5), (.6, -.28 + d, 1.05)], .025, esc, pai=g) for d in (-.13, .13)]
    torno([(0, 0), (.1, 0), (.1, .04), (.085, .045)], esc, 32, (.3, .25, zt + .17), pai=g); torno([(.08, 0), (.08, .1), (.06, .15), (0, .165)], amb, 32, (.3, .25, zt + .2), pai=g)
    for s in (1, -1):
        tubo([(s * .54, .02, 2.2), (s * .74, -.08, 2.24), (s * .8, -.1, 2.12)], .035, esc, pai=g); caixa(.24, .08, .34, esc, .035, (s * .82, -.1, 2.0), (0, 0, s * 14), g)

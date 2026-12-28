from kit import *
W, H, ESP = 2.24, 2.86, .34          # papel: largura, altura, espessura
def dobra(z): t = z / (H / 2); return .17 * (t + .1) ** 2 * np.where(t > -.1, 1, -1.35) - .13 * np.cos(t * 2.6) + .08    # topo cai para trás, pé vem para a frente
def poli(x, z, P):
    """distância com sinal até um polígono (negativo = dentro)"""
    d = np.full(x.shape, 1e9); s = np.ones(x.shape); n = len(P)
    for i in range(n):
        (ax, az), (bx, bz) = P[i], P[i - 1]; ex, ez = bx - ax, bz - az; wx, wz = x - ax, z - az; t = np.clip((wx * ex + wz * ez) / (ex * ex + ez * ez), 0, 1)
        d = np.minimum(d, (wx - ex * t) ** 2 + (wz - ez * t) ** 2); a, b, c = z >= az, z < bz, ex * wz > ez * wx; s = np.where((a & b & c) | (~a & ~b & ~c), -s, s)
    return s * np.sqrt(d)
def barra(x, z, cx, cz, w, h, r): qx, qz = abs(x - cx) - w / 2 + r, abs(z - cz) - h / 2 + r; return np.hypot(np.maximum(qx, 0), np.maximum(qz, 0)) + np.minimum(np.maximum(qx, qz), 0) - r
def placa(d2, y, meia, r): qx, qy = d2 + r, abs(y) - meia + r; return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r
def relevo_papel(cx, cz, w, h, alto, m, pai, r=None, n=170):
    """barra gordinha que nasce do papel e acompanha a curva dele"""
    r = r or h / 2 - .005; F = -ESP / 2; e = .2
    return sdf(lambda X, Y, Z: placa(barra(X, Z, cx, cz, w, h, r), Y - dobra(Z) - F, alto, min(alto * .85, h * .42)), (cx - w / 2, -.75, cz - h / 2), (cx + w / 2, .45, cz + h / 2), m, n, .8, pai=pai)
def quina(m, cor):
    """escurece de leve a espessura do papel, para o volume aparecer também no fundo claro"""
    T = m.node_tree; N, L = T.nodes, T.links; b = N["Principled BSDF"].inputs["Base Color"]; base = b.links[0].from_socket; s = N.new("ShaderNodeSeparateXYZ"); L.new(N.new("ShaderNodeTexCoord").outputs["Normal"], s.inputs[0])
    a = N.new("ShaderNodeMath"); a.operation = "ABSOLUTE"; L.new(s.outputs["Y"], a.inputs[0]); r = N.new("ShaderNodeMapRange"); r.inputs[1].default_value = .75; r.inputs[2].default_value = .15; L.new(a.outputs[0], r.inputs[0])
    x = N.new("ShaderNodeMix"); x.data_type = "RGBA"; L.new(r.outputs[0], x.inputs[0]); L.new(base, x.inputs[6]); x.inputs[7].default_value = lin(cor); L.new(x.outputs[2], b)
def monta(cam):
    mira(cam, 14, -31); g = vazio(rot=(0, 8, 0))
    papel = mat("#FFE9C8", rough=.36, coat=.35, coat_rough=.16, sss=.05, sss_cor=(1, .75, .5)); quina(papel, "#F2BC78"); verm = mat("#F42C16", rough=.3, coat=.22, coat_rough=.07, spec=.25); topo = mat("#E61E0A", rough=.32, coat=.18, coat_rough=.06, spec=.2); creme = mat("#FFE9C8", rough=.35, coat=.3); linha = mat("#FF7C30", rough=.3, coat=.3, coat_rough=.1, spec=.35)
    amar = mat("#FFC21A", rough=.27, coat=.35, coat_rough=.1, spec=.4); branco = mat("#FFFFFF", rough=.3, coat=.45, coat_rough=.14, sss=.05)
    # papel com pé em zigue-zague
    N, D, rq = 4, .38, .06; w, h = W / 2 - rq, H / 2 - rq; P = [(w, h), (-w, h)]
    P += [(-w + 2 * w * i / (2 * N), -h + (D if i % 2 else 0)) for i in range(2 * N + 1)]
    def folha(X, Y, Z):
        x, z = X[:, 0, :], Z[:, 0, :]; a = poli(x, z, P) - rq; b = barra(x, z, 0, 0, W, H, .26); b = np.where(z > 0, b, -9); d = gaussian_filter(np.maximum(a, b), 1.8)
        return placa(d[:, None, :], Y - dobra(Z), ESP / 2, .12)
    sdf(folha, (-W / 2, -.65, -H / 2), (W / 2, .55, H / 2), papel, 250, 1., pai=g)
    # cabeçalho e linhas
    relevo_papel(0, .91, 1.66, .58, .13, topo, g, .22)
    relevo_papel(0, .33, 1.66, .27, .11, linha, g); relevo_papel(-.25, -.12, 1.16, .27, .11, linha, g); relevo_papel(-.46, -.60, .74, .30, .12, amar, g)
    # selo com visto
    r = .81; s = vazio((.88, float(dobra(-.74)) - ESP / 2 - .12, -.76), (-6, 0, -4), g)
    perfil = [(0, -.17), (r - .10, -.17), (r - .03, -.14), (r, -.07), (r, .05), (r - .03, .12), (r - .09, .15), (r - .17, .15), (r - .21, .115), (r - .26, .10), (0, .10)]
    torno(perfil, verm, 128, rot=(90, 0, 0), pai=s, sub=2, angulo=180)
    a = r - .155; tubo([(a * math.cos(2 * math.pi * i / 32), -.15, a * math.sin(2 * math.pi * i / 32)) for i in range(32)], .024, creme, pai=s, fecha=True)
    def visto(X, Y, Z):
        def cap(ax, az, bx, bz): ex, ez = bx - ax, bz - az; t = np.clip(((X - ax) * ex + (Z - az) * ez) / (ex * ex + ez * ez), 0, 1); return np.hypot(X - ax - ex * t, Z - az - ez * t)
        return placa(smin(cap(-.33, .02, -.09, -.23), cap(-.09, -.23, .34, .25), .04) - .135, Y + .13, .13, .085)
    sdf(visto, (-.5, -.3, -.4), (.5, .05, .42), branco, 150, .8, pai=s)

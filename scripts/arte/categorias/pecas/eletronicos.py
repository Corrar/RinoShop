from kit import *
from PIL import Image, ImageDraw
def tela(W=910, H=1240):
    """papel de parede coral/laranja com ondas largas, um acento roxo embaixo e reflexo diagonal de vidro"""
    y, x = np.mgrid[0:H, 0:W].astype(np.float32); x /= W; y /= H
    def c(h): return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32)
    pal = [c(q) for q in ("#FFC247", "#FF9A2E", "#FF6A3A", "#F7452F", "#E23A3A")]; t = np.clip(y * .9 + x * .22 + .05 * np.sin(4 * x + 5 * y), 0, .9999) * 4; i = t.astype(int); f = (t - i)[..., None]; f = f * f * (3 - 2 * f); P = np.stack(pal + [pal[-1]])
    im = P[i] * (1 - f) + P[i + 1] * f
    for k, (a, b, h, op) in enumerate([(.60, .07, "#FF8A4A", .55), (.74, -.09, "#D9304A", .6), (.88, .06, "#7A35D9", .75)]):
        l = a + b * np.sin(3.2 * x + k * 1.7); m = 1 / (1 + np.exp(-np.clip((y - l) * 400, -50, 50))); s = m * np.exp(-np.clip(y - l, 0, 1) * 4) * op; im = im * (1 - s[..., None]) + c(h) * s[..., None]
    d = x * .62 + y * 1.0   # reflexo diagonal: uma faixa larga e uma fina, de borda macia
    sg = lambda q, w: 1 / (1 + np.exp(-np.clip(q / w, -50, 50)))
    r = (sg(d - .30, .006) - sg(d - .62, .006)) * .42 + (sg(d - .67, .005) - sg(d - .72, .005)) * .34; r = r * np.clip(1.1 - .35 * y, 0, 1)
    im = im * (1 - r[..., None]) + 255 * r[..., None]
    return Image.fromarray(np.clip(im, 0, 255).astype("uint8")).convert("RGBA")
def rr(w, h, r, n=14):  # contorno arredondado
    P = []
    for cx, cz, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(n + 1): a = R(a0 + 90 * i / n); P.append((cx + r * math.cos(a), cz + r * math.sin(a)))
    return P
def monta(cam):
    mira(cam, 16)
    # celular gordinho
    W, H, E = 2.36, 3.1, .42; g = vazio(at=(-.42, 0, 0), rot=(-8, -9, -24))
    corpo = mat("#F2452A", rough=.28, metal=.15, coat=.6); preto = mat("#17131F", rough=.08, coat=1.); chapa(rr(W, H, .36, 18), E, corpo, .13, pai=g, seg=8)
    y0 = -E / 2; chapa(rr(W - .15, H - .15, .30, 18), .07, preto, .03, at=(0, y0 - .008, 0), pai=g, seg=6)
    im = tela(); mk = Image.new("L", im.size, 0); ImageDraw.Draw(mk).rounded_rectangle((0, 0, im.width - 1, im.height - 1), 88, fill=255); im.putalpha(mk)
    t = mat_img(im, rough=.1, coat=.8); T = t.node_tree; b = T.nodes["Principled BSDF"]; tx = [n for n in T.nodes if n.type == "TEX_IMAGE"][0]; T.links.new(tx.outputs["Color"], b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value = .22
    yt = y0 - .046; plano(W - .31, H - .31, t, at=(0, yt, 0), pai=g)
    chapa(rr(.50, .15, .074), .03, preto, .008, at=(0, yt - .008, H / 2 - .32), pai=g)
    for z, h in ((.8, .3), (.25, .55)): caixa(.07, .15, h, corpo, .034, at=(W / 2 + .015, .01, z), pai=g)
    # quatro ícones grandes em relevo
    br = mat("#FFFFFF", rough=.3, coat=.5, sss=.05); s = .78
    def ic(x, z, h): e = vazio((x, yt - .05, z), pai=g); chapa(rr(s, s, .2), .13, mat(h, rough=.25, coat=.7), .05, pai=e, seg=6); return e
    e = ic(-.49, .62, "#22B573"); chapa(rr(.40, .30, .14), .07, br, .025, (0, -.08, .025), pai=e); chapa([(-.13, -.06), (.05, -.06), (-.13, -.21)], .06, br, .018, (0, -.08, 0), pai=e)
    e = ic(.49, .62, "#1E8BFF"); q = [(-.13, -.18), (.19, 0), (-.13, .18)]; chapa(q, .07, br, .03, (0, -.08, 0), pai=e)
    e = ic(-.49, -.34, "#FFFFFF"); w = np.linspace(0, 2 * math.pi, 60, endpoint=False); chapa([(.0128 * 16 * math.sin(a) ** 3, .0128 * (13 * math.cos(a) - 5 * math.cos(2 * a) - 2 * math.cos(3 * a) - math.cos(4 * a) + 2)) for a in w], .08, mat("#F5342C", rough=.25, coat=.6), .012, (0, -.08, 0), pai=e)
    # fone apoiado no mesmo chão, encostado na base do aparelho
    cl = mat("#5B2FD6", rough=.28, coat=.6, coat_rough=.1); es = mat("#FF7A2E", rough=.55, sss=.05, bump=.1, bump_esc=30); tec = mat("#C2431A", rough=.8, bump=.3, bump_esc=45); cr = mat("#FFB23E", rough=.25, coat=.6)
    f = vazio(at=(.66, -1.35, -.74), rot=(-9, 5, 34), esc=1.0)
    def arco(u, v):
        a = R(6 + 168 * u); q = 2 * math.pi * v; s = .5 + .5 * math.sin(math.pi * u) ** .6; e, l = .12 + .04 * s, .17 + .13 * s
        c, k = math.cos(q), math.sin(q); c = math.copysign(abs(c) ** .7, c); k = math.copysign(abs(k) ** .7, k)
        return ((.98 + e * c) * math.cos(a), l * k, (1.02 + e * c) * math.sin(a))
    superficie(arco, 60, 24, cl, sub=1, pai=f)
    def forro(u, v):
        a = R(32 + 116 * u); q = 2 * math.pi * v; s = max(math.sin(math.pi * u), 0) ** .35; return ((.83 + .11 * s * math.cos(q)) * math.cos(a), .25 * s * math.sin(q), (.87 + .11 * s * math.cos(q)) * math.sin(a))
    superficie(forro, 50, 20, es, sub=1, pai=f)
    for sx in (-1, 1):
        c = vazio(at=(sx * .95, 0, -.30), rot=(0, sx * 90 + sx * 8, 0), pai=f)
        k = (1.16, 1.02, 1.15); torno([(0, -.02), (.54, -.02), (.62, .02), (.65, .11), (.62, .22), (.52, .31), (.35, .35), (0, .355)], cl, pai=c, esc=k); torno([(.37, .33), (.37, .365), (.33, .39), (0, .40)], cr, pai=c, esc=k)
        torno([(0, -.1), (.2, -.1), (.24, -.16), (.28, -.27), (.38, -.33), (.49, -.31), (.58, -.21), (.60, -.08), (.55, .01), (0, .01)], es, pai=c, esc=k)
        torno([(0, -.125), (.17, -.125), (.215, -.14), (.235, -.185)], tec, pai=c, esc=k)   # tecido do falante, mais escuro
        torno([(.60, .06), (.655, .075), (.678, .11), (.655, .145), (.60, .16)], cr, pai=c, esc=k)   # friso

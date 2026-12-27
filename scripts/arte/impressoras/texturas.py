"""Texturas genéricas (sem marca) feitas com PIL, dentro do Python do Blender."""
import os, random
from PIL import Image, ImageDraw, ImageFont
T = os.path.join(os.path.dirname(os.path.abspath(__file__)), "tex")
FB = "/usr/share/fonts/opentype/inter/Inter-Bold.otf"; FX = "/usr/share/fonts/opentype/inter/Inter-Black.otf"
def F(s, p=FB): return ImageFont.truetype(p, int(s))
INK = (38, 38, 42)

def RR(d, c, r, fill):
    a, b, x, y = [int(round(v)) for v in c]; x = max(x, a + 2); y = max(y, b + 2); d.rounded_rectangle((a, b, x, y), max(0, min(r, (x - a) // 2 - 1, (y - b) // 2 - 1)), fill=fill)

def _salva(im, nome):
    os.makedirs(T, exist_ok=True); p = os.path.join(T, nome + ".png"); im.save(p); return p

def barras(d, x, y, w, h, seed=3, cor=INK, m=None):
    rnd = random.Random(seed); m = m or max(2, w // 60); cx = x
    while cx < x + w - m:
        b = m * rnd.choice((1, 1, 2, 3)); d.rectangle((cx, y, min(cx + b - 1, x + w), y + h), fill=cor); cx += b + m * rnd.choice((1, 1, 2))

def qr(d, x, y, s, seed=5, cor=INK):
    n = 15; c = s / n; rnd = random.Random(seed)
    for i in range(n):
        for j in range(n):
            if rnd.random() < .48: d.rectangle((x + i * c, y + j * c, x + (i + 1) * c, y + (j + 1) * c), fill=cor)
    for a, b in ((0, 0), (n - 5, 0), (0, n - 5)):
        X, Y = x + a * c, y + b * c
        d.rectangle((X - 1, Y - 1, X + 5 * c + 1, Y + 5 * c + 1), fill="white"); d.rectangle((X, Y, X + 5 * c, Y + 5 * c), fill=cor)
        d.rectangle((X + c, Y + c, X + 4 * c, Y + 4 * c), fill="white"); d.rectangle((X + 1.8 * c, Y + 1.8 * c, X + 3.2 * c, Y + 3.2 * c), fill=cor)

def cupom(larg, comp):
    W = 512; H = max(200, int(W * comp / larg)); im = Image.new("RGB", (W, H), (250, 249, 246)); d = ImageDraw.Draw(im)
    y = 34; RR(d, (136, y, W - 136, y + 30), 8, fill=INK); y += 48
    RR(d, (180, y, W - 180, y + 13), 6, fill=(120, 120, 124)); y += 36
    def trac():
        nonlocal y
        for x in range(36, W - 36, 26): d.rectangle((x, y, x + 14, y + 4), fill=(110, 110, 114))
        y += 24
    trac(); rnd = random.Random(2); n = 0
    while y < H - 40:
        for k in range(3):
            w = rnd.randint(150, 250)
            RR(d, (36, y, 36 + w, y + 15), 6, fill=(78, 78, 82)); RR(d, (W - 116, y, W - 36, y + 15), 6, fill=(78, 78, 82)); y += 32
        trac()
        RR(d, (36, y, 190, y + 32), 8, fill=INK); RR(d, (W - 176, y, W - 36, y + 32), 8, fill=INK); y += 54
        n += 1
        if n == 1: barras(d, 96, y, W - 192, 74); y += 100
    return _salva(im, f"cupom_{int(larg)}_{int(comp)}")

def etiqueta_envio(larg, comp):
    W = 512; H = int(W * comp / larg); im = Image.new("RGB", (W, H), (251, 251, 249)); d = ImageDraw.Draw(im)
    b = 18; d.rectangle((b, b, W - b, H - b), outline=INK, width=6)
    y = b + H * .10
    RR(d, (b + 24, b + 18, b + 210, y - 8), 6, fill=INK); d.line((b, y + 6, W - b, y + 6), fill=INK, width=5)
    for i, w in enumerate((290, 240, 200)): RR(d, (b + 24, y + 26 + i * 32, b + 24 + w, y + 42 + i * 32), 6, fill=(80, 80, 84))
    s = min(120, H * .24); qr(d, W - b - 24 - s, y + 20, s)
    y2 = y + 34 + max(s, 90); d.line((b, y2, W - b, y2), fill=INK, width=5)
    barras(d, b + 44, int(y2 + 20), W - 2 * b - 88, int(max(30, H - b - y2 - 58)), m=6)
    RR(d, (W / 2 - 110, H - b - 28, W / 2 + 110, H - b - 14), 6, fill=(80, 80, 84))
    return _salva(im, f"envio_{int(larg)}_{int(comp)}")

def etiqueta_preco(larg, comp):
    W = 512; H = int(W * comp / larg); im = Image.new("RGB", (W, H), (251, 251, 249)); d = ImageDraw.Draw(im)
    y = 0; h = min(H, int(W * .62)); k = 0
    while y < H:
        RR(d, (36, y + h * .10, 330, y + h * .20), 8, fill=INK); RR(d, (36, y + h * .26, 230, y + h * .33), 6, fill=(120, 120, 124))
        barras(d, 36, int(y + h * .42), 440, int(h * .36), seed=3 + k, m=7); RR(d, (130, y + h * .84, 382, y + h * .90), 6, fill=(80, 80, 84))
        y += h; k += 1
        d.line((0, y, W, y), fill=(196, 196, 194), width=5)
    return _salva(im, f"preco_{int(larg)}_{int(comp)}")

def a4(larg, comp):
    W = 512; H = int(W * comp / larg); im = Image.new("RGB", (W, H), (251, 251, 250)); d = ImageDraw.Draw(im)
    RR(d, (50, 50, 300, 78), 8, fill=INK); y = 112; rnd = random.Random(4)
    d.rectangle((330, 112, W - 50, 250), fill=(121, 158, 196)); d.polygon(((330, 250), (380, 175), (415, 215), (435, 190), (W - 50, 250)), fill=(74, 110, 150))
    while y < H - 40:
        RR(d, (50, y, (300 if y < 260 else W - 50 - rnd.choice((0, 20, 90))), y + 11), 5, fill=(128, 128, 134)); y += 27
    return _salva(im, f"a4_{int(larg)}_{int(comp)}")

def formulario(larg, comp):
    W = 640; H = int(W * comp / larg); im = Image.new("RGB", (W, H), (250, 250, 247)); d = ImageDraw.Draw(im)
    y = 0; i = 0
    while y < H:
        if i % 2 == 0: d.rectangle((44, y, W - 44, y + 26), fill=(214, 232, 220))
        RR(d, (66, y + 8, 66 + (200, 260, 160)[i % 3], y + 18), 4, fill=(96, 96, 102)); RR(d, (W - 190, y + 8, W - 70, y + 18), 4, fill=(96, 96, 102))
        for x in (20, W - 20): d.ellipse((x - 8, y + 5, x + 8, y + 21), fill=(70, 70, 74))
        y += 26; i += 1
    for x in (40, W - 41): d.line((x, 0, x, H), fill=(190, 190, 188), width=2)
    return _salva(im, f"form_{int(larg)}_{int(comp)}")

def foto(larg, comp):
    """desenho de gatinho/coração, estilo mini impressora térmica"""
    W = 512; H = int(W * comp / larg); im = Image.new("RGB", (W, H), (250, 249, 246)); d = ImageDraw.Draw(im)
    cx, cy, r = W / 2, min(H * .5, 250), min(150, H * .32)
    g = (62, 62, 66)
    for s in (-1, 1): d.polygon(((cx + s * r * .95, cy - r * .2), (cx + s * r * .85, cy - r * 1.25), (cx + s * r * .2, cy - r * .85)), fill=g)
    d.ellipse((cx - r, cy - r * .92, cx + r, cy + r * .92), fill=g)
    for s in (-1, 1): d.ellipse((cx + s * r * .42 - r * .17, cy - r * .25, cx + s * r * .42 + r * .17, cy + r * .12), fill=(250, 249, 246))
    d.polygon(((cx - r * .12, cy + r * .28), (cx + r * .12, cy + r * .28), (cx, cy + r * .42)), fill=(250, 249, 246))
    y = cy + r * 1.25
    while y < H - 24: RR(d, (110, y, W - 110, y + 16), 8, fill=(110, 110, 114)); y += 36
    return _salva(im, f"foto_{int(larg)}_{int(comp)}")

def tela(larg, alt, tipo="pos", cor=(47, 111, 237)):
    W = 400; H = int(W * alt / larg); im = Image.new("RGB", (W, H), (244, 246, 250)); d = ImageDraw.Draw(im); m = 26
    if tipo == "pos":      # tela de valor a pagar
        d.rectangle((0, 0, W, H), fill=(244, 246, 250)); d.rectangle((0, 0, W, H * .2), fill=cor)
        RR(d, (m, H * .07, W * .5, H * .13), 8, fill="white")
        d.text((W / 2, H * .47), "R$ 48,90", font=F(W * .19, FX), fill=(28, 32, 44), anchor="mm")
        RR(d, (m, H * .72, W - m, H * .92), 18, fill=(28, 160, 90))
    elif tipo == "app":    # terminal com lista e botão
        d.rectangle((0, 0, W, H * .13), fill=cor); RR(d, (m, H * .045, W * .55, H * .085), 8, fill="white")
        y = H * .17; hh = H * .125; cs = [(240, 146, 64), (226, 84, 84), (92, 178, 110), (120, 120, 210)]
        for i in range(4):
            RR(d, (m, y, W - m, y + hh), 14, fill="white"); RR(d, (m + 10, y + 10, m + hh - 10, y + hh - 10), 10, fill=cs[i])
            RR(d, (m + hh + 6, y + hh * .26, W * .68, y + hh * .42), 6, fill=(70, 74, 86)); RR(d, (m + hh + 6, y + hh * .58, W * .5, y + hh * .72), 6, fill=(170, 174, 186)); y += hh + H * .018
        RR(d, (m, H * .80, W - m, H * .94), 18, fill=(28, 160, 90)); RR(d, (W * .3, H * .855, W * .7, H * .885), 8, fill="white")
    elif tipo == "pdv":    # caixa: grade de produtos + total
        d.rectangle((0, 0, W, H * .13), fill=cor); cs = [(240, 146, 64), (226, 84, 84), (92, 178, 110), (120, 120, 210), (236, 190, 70), (80, 160, 200)]
        for i in range(6):
            x = 14 + (i % 3) * 84; y = H * .20 + (i // 3) * H * .39; RR(d, (x, y, x + 74, y + H * .34), 8, fill=cs[i])
        d.rectangle((274, H * .13, W, H), fill="white")
        for i in range(4): RR(d, (288, H * (.21 + i * .12), 372 - i * 9, H * (.26 + i * .12)), 4, fill=(120, 124, 136))
        RR(d, (288, H * .76, W - 14, H * .92), 8, fill=(28, 160, 90))
    elif tipo == "menu":   # telinha de escritório
        d.rectangle((0, 0, W, H), fill=(22, 42, 74))
        for i in range(3):
            x = W * (.08 + i * .30); RR(d, (x, H * .2, x + W * .24, H * .72), 14, fill=[(74, 144, 226), (92, 178, 110), (240, 146, 64)][i])
    else:                  # lcd monocromático
        d.rectangle((0, 0, W, H), fill=(150, 186, 160))
        for i in range(2): RR(d, (m, H * (.2 + i * .34), W * (.8 - .2 * i), H * (.38 + i * .34)), 6, fill=(34, 52, 40))
    return _salva(im, f"tela_{tipo}_{int(larg)}_{int(alt)}_{'%02x%02x%02x' % tuple(cor)}")

def glifo(g, cor=(255, 255, 255)):
    """símbolo de botão com fundo transparente: power, feed, pausa, x, <, ok, dígitos, bt, wifi, gota"""
    S = 128; im = Image.new("RGBA", (S, S), (*cor, 0)); d = ImageDraw.Draw(im); c = (*cor, 255)
    if g == "power": d.arc((26, 28, 102, 104), -50, 230, fill=c, width=12); RR(d, (58, 16, 70, 62), 6, fill=c)
    elif g == "feed": d.polygon(((64, 20), (102, 66), (26, 66)), fill=c); RR(d, (26, 82, 102, 98), 6, fill=c)
    elif g == "pausa": RR(d, (34, 26, 54, 102), 6, fill=c); RR(d, (74, 26, 94, 102), 6, fill=c)
    elif g == "gota": d.ellipse((34, 48, 94, 108), fill=c); d.polygon(((64, 12), (90, 62), (38, 62)), fill=c)
    elif g == "bt": d.line(((38, 40), (88, 88), (64, 112), (64, 16), (88, 40), (38, 88)), fill=c, width=9, joint="curve")
    elif g == "wifi":
        for r in (56, 38, 20): d.arc((64 - r, 92 - r, 64 + r, 92 + r), 225, 315, fill=c, width=10)
        d.ellipse((56, 84, 72, 100), fill=c)
    else: d.text((64, 64), str(g), font=F(92 if len(str(g)) == 1 else 60), fill=c, anchor="mm")
    n = {"*": "ast", "#": "cer", "<": "lt"}.get(g, g)
    return _salva(im, f"g_{n}_{'%02x%02x%02x' % tuple(cor)}")

def branco(larg, comp): return _salva(Image.new('RGB', (64, 64), (250, 250, 248)), 'branco')

PAPEIS = dict(branco=branco, cupom=cupom, envio=etiqueta_envio, preco=etiqueta_preco, a4=a4, formulario=formulario, foto=foto)

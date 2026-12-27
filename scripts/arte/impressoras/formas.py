"""Formas paramétricas. Cada função recebe o modelo (dict do JSON) e devolve a lista de peças do motor.
Campos comuns: dim [L,A,P] mm, cor, cor_tampa, cor_painel, botoes[], leds[], papel{}, det[] (extras), perfil, canto."""
def _g(m, k, d): v = m.get(k); return d if v is None else v
def _papel(m, base):
    p = m.get("papel", {})
    if p is None or p is False: return None
    return {**base, **p}
def _det(m, *grupos):
    out = list(m.get("det_padrao") or [])
    for g in grupos: out += g
    out += m.get("det") or []
    for b in m.get("botoes") or []: out.append({"t": "botao", **b})
    for b in m.get("leds") or []: out.append({"t": "led", **b})
    return out
def _pad(m, k, padrao): return [] if m.get(k) is not None else padrao
def _principal(m, base):
    """mistura ajustes livres: qualquer chave em m['corpo'] sobrescreve a peça principal; m['pecas_extra'] soma peças"""
    base.update(m.get("corpo") or {}); return base

def mesa80_frente(m):
    L, A, P = _g(m, "dim", [140, 146, 195]); c = m.get("cor", "#1d1d1f"); pn = m.get("cor_painel", "#0f0f11")
    pf = _g(m, "perfil", [[0, 0, 5], [0, .70, 8], [.20, 1, 9], [1, 1, 9], [1, 0, 5]])
    d = dict(dim=[L, A, P], cor=c, canto=_g(m, "canto", 6), perfil=pf,
        tampas=_g(m, "tampas", [dict(reg=[[.13, 1.3], [.13, .84], [.30, .60], [1.3, .60], [1.3, 1.3]], cor=m.get("cor_tampa"))]),
        papel=_papel(m, dict(face="frente", x=.5, y=.875, larg=min(80, L * .6), comp=78, ang=[68, 104], tipo="cupom")),
        det=_det(m, [dict(t="fenda", face="frente", x=.5, y=.865, w=min(80, L * .6) + 6, h=5, serra=1)] if m.get("papel", {}) is not False else [],
            _pad(m, "det_padrao", [dict(t="painel", x=.5, y=.34, w=L * .80, h=A * .40, r=5, cor=pn, brilho=.5)]),
            _pad(m, "botoes", [dict(t="botao", x=.80, y=.34, w=13, h=13, cor="#37373b", g="feed")]),
            _pad(m, "leds", [dict(t="led", x=.18 + i * .09, y=.34, w=6, cor=k) for i, k in enumerate(("#28d86a", "#3a8bff", "#ff5a3a"))])))
    return [_principal(m, d)]

def mesa80_topo(m):
    L, A, P = _g(m, "dim", [150, 142, 192]); c = m.get("cor", "#161618")
    pf = _g(m, "perfil", [[0, 0, 6], [-.0, .58, 46], [.20, 1, 60], [.80, 1, 52], [1, .62, 34], [1, 0, 6]])
    d = dict(dim=[L, A, P], cor=c, canto=_g(m, "canto", 13), perfil=pf, seg=16, brilho=_g(m, "brilho", .25),
        tampas=_g(m, "tampas", [dict(reg=[[.40, 1.3], [.40, .72], [.52, .50], [1.3, .50], [1.3, 1.3]], cor=m.get("cor_tampa"))]),
        papel=_papel(m, dict(face="topo", x=.5, y=.37, larg=min(80, L * .58), comp=82, ang=[82, 108], tipo="cupom")),
        det=_det(m, [dict(t="fenda", face="topo", x=.5, y=.375, w=min(80, L * .58) + 6, h=6, serra=1)],
            _pad(m, "det_padrao", [dict(t="painel", x=.5, y=.40, w=L * .70, h=A * .50, r=18, cor=m.get("cor_painel", "#3b3d42"), rugos=.35)]),
            _pad(m, "botoes", [dict(t="botao", x=.5, y=.30, w=30, h=11, cor="#1a1a1c", g="feed")]),
            _pad(m, "leds", [dict(t="led", x=.40 + i * .10, y=.47, w=6, cor=k) for i, k in enumerate(("#28d86a", "#ffb02e", "#ff4a3a"))])))
    return [_principal(m, d)]

def mesa58(m):
    L, A, P = _g(m, "dim", [118, 108, 150]); lp = min(58, L * .6)
    d = dict(dim=[L, A, P], cor=m.get("cor", "#1d1d1f"), canto=_g(m, "canto", 8), perfil=_g(m, "perfil", [[0, 0, 6], [0, .66, 16], [.24, 1, 16], [1, 1, 14], [1, 0, 6]]),
        tampas=_g(m, "tampas", [dict(reg=[[.24, 1.3], [.24, .58], [1.3, .58], [1.3, 1.3]], cor=m.get("cor_tampa"))]),
        papel=_papel(m, dict(face="topo", x=.5, y=.215, larg=lp, comp=62, ang=[72, 104], tipo="cupom")),
        det=_det(m, [dict(t="fenda", face="topo", x=.5, y=.215, w=lp + 5, h=5, serra=1)],
            _pad(m, "botoes", [dict(t="botao", x=.80, y=.40, w=12, cor="#3a3a3e", g="feed")]),
            _pad(m, "leds", [dict(t="led", x=.17, y=.46, w=5.5, cor="#28d86a"), dict(t="led", x=.17, y=.34, w=5.5, cor="#ff4a3a")])))
    return [_principal(m, d)]

def portatil(m, L0=79, A0=108, P0=46, lp=58):
    L, A, P = _g(m, "dim", [L0, A0, P0]); lp = min(m.get("larg_papel", lp), L * .76)
    d = dict(dim=[L, A, P], cor=m.get("cor", "#1b1b1d"), canto=_g(m, "canto", 8), perfil=_g(m, "perfil", [[.06, 0, 8], [0, .30, 20], [0, .93, 12], [.10, 1, 8], [1, 1, 12], [1, 0, 8]]),
        tampas=_g(m, "tampas", [dict(reg=[[-.3, .42], [.62, .42], [.62, .93], [.36, 1.3], [-.3, 1.3]], cor=m.get("cor_tampa"))]),
        papel=_papel(m, dict(face="topo", x=.5, y=.40, larg=lp, comp=50, ang=[88, 112], tipo="cupom")),
        det=_det(m, [dict(t="fenda", face="topo", x=.5, y=.42, w=lp + 3, h=4, serra=1)],
            _pad(m, "det_padrao", [dict(t="painel", x=.5, y=.70, w=L * .74, h=A * .34, r=5, cor=m.get("cor_painel", "#29292c"), esp=.8)]),
            _pad(m, "botoes", [dict(t="botao", x=.30, y=.22, w=13, cor="#35363a", g="power"), dict(t="botao", x=.70, y=.22, w=13, cor="#35363a", g="feed")]),
            _pad(m, "leds", [dict(t="led", x=.5, y=.26, w=3.4, cor="#3a8bff"), dict(t="led", x=.5, y=.18, w=3.4, cor="#28d86a")])))
    return [_principal(m, d)]
def portatil80(m): return portatil(m, 112, 118, 58, 80)

def etiqueta_mesa(m):
    L, A, P = _g(m, "dim", [215, 180, 265]); lp = m.get("larg_papel", 104); a = _g(m, "altura_saida", .40)
    d = dict(dim=[L, A, P], cor=m.get("cor", "#2a2b2e"), canto=_g(m, "canto", 10),
        perfil=_g(m, "perfil", [[0, 0, 8], [0, a - .02, 7], [.07, a + .03, 2], [.09, a + .28, 40], [.28, 1, 50], [.90, 1, 30], [1, .70, 20], [1, 0, 8]]), seg=14,
        tampas=_g(m, "tampas", [dict(reg=[[-.3, a + .01], [1.3, a + .01], [1.3, 1.3], [-.3, 1.3]], cor=m.get("cor_tampa", "#3a3b3f"))]),
        papel=_papel(m, dict(face="frente", x=.5, y=a + .05, larg=lp, comp=112, ang=[6, -78], tipo="envio", curva=.8, dentro=20)),
        det=_det(m, [dict(t="fenda", face="frente", x=.5, y=a + .055, w=lp + 12, h=10, serra=1)],
            _pad(m, "det_padrao", [dict(t="janela", face="topo", x=.5, y=.60, w=L * .46, h=P * .34, r=10)]),
            _pad(m, "botoes", [dict(t="botao", x=.86, y=a * .55, w=17, cor="#d9dadd", g="feed", cor_g="#333336")]),
            _pad(m, "leds", [dict(t="led", x=.86, y=a * .86, w=6, cor="#28d86a")])))
    return [_principal(m, d)]

def etiqueta_envio(m):
    L, A, P = _g(m, "dim", [220, 128, 180]); lp = m.get("larg_papel", 104)
    d = dict(dim=[L, A, P], cor=m.get("cor", "#1e1e20"), canto=_g(m, "canto", 9), perfil=_g(m, "perfil", [[0, 0, 8], [0, .52, 9], [.30, 1, 26], [1, 1, 18], [1, 0, 8]]), seg=12,
        tampas=_g(m, "tampas", [dict(reg=[[-.3, .56], [1.3, .56], [1.3, 1.3], [-.3, 1.3]], cor=m.get("cor_tampa"))]),
        papel=_papel(m, dict(face="frente", x=.5, y=.60, larg=lp, comp=134, ang=[14, -66], tipo="envio", curva=.8, dentro=12)),
        det=_det(m, [dict(t="fenda", face="frente", x=.5, y=.60, w=lp + 14, h=9, serra=1)],
            _pad(m, "botoes", [dict(t="botao", x=.88, y=.34, w=16, cor="#3a3b3f", g="feed")]),
            _pad(m, "leds", [dict(t="led", x=.88, y=.56 - .08, w=6, cor="#3a8bff")])))
    return [_principal(m, d)]

def etiqueta_retro(m):
    """caixinha arredondada com alça e visor (tipo B21)"""
    L, A, P = _g(m, "dim", [88, 92, 74]); lp = m.get("larg_papel", 50); c = m.get("cor", "#efe3c8"); al = m.get("cor_alca", "#8a5a3a")
    d = dict(dim=[L, A, P], eixo="y", cor=c, canto=_g(m, "canto", 6), perfil=_g(m, "perfil", [[0, 0, 15], [0, 1, 20], [1, 1, 20], [1, 0, 15]]), seg=14,
        tampas=_g(m, "tampas", [dict(reg=[[-.3, .60], [1.3, .60], [1.3, 1.3], [-.3, 1.3]], cor=m.get("cor_tampa"))]),
        papel=_papel(m, dict(face="frente", x=.5, y=.60, larg=lp, comp=44, ang=[4, -72], tipo="preco", curva=.7, dentro=8)),
        det=_det(m, _pad(m, "det_padrao", [dict(t="relevo", x=.5, y=.60, w=L * .80, h=17, r=8, cor=m.get("cor_painel", "#3a2f28"), esp=2.5), dict(t="janela", face="topo", x=.5, y=.5, w=L * .5, h=P * .42, r=7, cor="#4a4038")]),
            [dict(t="fenda", x=.5, y=.60, w=lp + 4, h=5, aro=0, sobe=3)],
            _pad(m, "botoes", [dict(t="botao", x=.80, y=.22, w=14, cor="#d9793a", g="power"), ]),
            _pad(m, "leds", [dict(t="led", x=.20, y=.22, w=4, cor="#28d86a")])))
    ex = [] if m.get("alca") is False else [dict(tipo="tubo", r=2.6, cor=al, pts=[[-L * .40, 0, A * .90], [-L * .40, 0, A * 1.10], [-L * .26, 0, A * 1.26], [L * .26, 0, A * 1.26], [L * .40, 0, A * 1.10], [L * .40, 0, A * .90]])]
    return [_principal(m, d)] + ex

def etiqueta_bastao(m):
    """bastão em pé (tipo D11)"""
    L, A, P = _g(m, "dim", [54, 130, 30]); lp = m.get("larg_papel", 15)
    d = dict(dim=[L, A, P], eixo="y", cor=m.get("cor", "#f1f1ef"), canto=_g(m, "canto", 7), perfil=_g(m, "perfil", [[0, 0, 15], [0, 1, 15], [1, 1, 15], [1, 0, 15]]), seg=14,
        tampas=_g(m, "tampas", [dict(reg=[[-.3, .52], [1.3, .52], [1.3, 1.3], [-.3, 1.3]], cor=m.get("cor_tampa"))]),
        papel=_papel(m, dict(face="topo", x=.5, y=.5, larg=lp, comp=34, ang=[90, 100], tipo="preco")),
        det=_det(m, [dict(t="fenda", face="topo", x=.5, y=.5, w=lp + 4, h=4, cor_aro=m.get("cor_painel", "#c9cacc"))],
            _pad(m, "botoes", [dict(t="botao", x=.5, y=.30, w=20, cor=m.get("cor_detalhe", "#e9e9e7"), cor_aro="#9a9b9e", g="power", cor_g="#5a5b60")]),
            _pad(m, "leds", [dict(t="led", x=.5, y=.44, w=3.2, cor="#28d86a")])))
    return [_principal(m, d)]

def etiqueta_compacta(m):
    """compacta em pé, etiqueta sai em cima (tipo M110)"""
    L, A, P = _g(m, "dim", [82, 100, 62]); lp = m.get("larg_papel", 46)
    d = dict(dim=[L, A, P], cor=m.get("cor", "#f0f0ee"), canto=_g(m, "canto", 11), perfil=_g(m, "perfil", [[0, 0, 12], [0, .80, 16], [.20, 1, 14], [1, 1, 20], [1, 0, 12]]), seg=12,
        tampas=_g(m, "tampas", [dict(reg=[[.34, 1.3], [.34, .40], [1.3, .40], [1.3, 1.3]], cor=m.get("cor_tampa", "#232326"))]),
        papel=_papel(m, dict(face="topo", x=.5, y=.29, larg=lp, comp=44, ang=[78, 100], tipo="preco")),
        det=_det(m, [dict(t="fenda", face="topo", x=.5, y=.29, w=lp + 5, h=5, serra=1)],
            _pad(m, "botoes", [dict(t="botao", x=.5, y=.34, w=18, cor="#232326", g="power")]),
            _pad(m, "leds", [dict(t="led", x=.5, y=.56, w=3.6, cor="#28d86a")])))
    return [_principal(m, d)]

def mini_foto(m):
    """quadradinha de bolso (tipo A6), em pé, papel em cima"""
    L, A, P = _g(m, "dim", [86, 100, 40]); lp = m.get("larg_papel", 57)
    d = dict(dim=[L, A, P], eixo="y", cor=m.get("cor", "#f3f3f1"), canto=_g(m, "canto", 9), perfil=_g(m, "perfil", [[0, 0, 20], [0, 1, 20], [1, 1, 20], [1, 0, 20]]), seg=14,
        tampas=_g(m, "tampas", [dict(reg=[[-.3, .66], [.60, .66], [.60, 1.3], [-.3, 1.3]], cor=m.get("cor_tampa"))]),
        papel=_papel(m, dict(face="topo", x=.5, y=.45, larg=lp, comp=60, ang=[90, 112], tipo="foto")),
        det=_det(m, [dict(t="fenda", face="topo", x=.5, y=.45, w=lp + 4, h=4, cor_aro="#8d8e92")],
            _pad(m, "botoes", [dict(t="botao", x=.5, y=.20, w=13, cor="#dfe0e2", cor_aro="#8d8e92", g="power", cor_g="#55565a")]),
            _pad(m, "leds", [dict(t="led", x=.5, y=.35, w=3.4, cor="#3a8bff")])))
    return [_principal(m, d)]

def gatinho(m):
    """cabeça de gatinho com duas orelhas (m['orelhas'] = false tira; cor_orelha)"""
    L, A, P = _g(m, "dim", [84, 106, 44]); lp = min(m.get("larg_papel", 57), L * .50); o = "#26262a"; H = A * .75; c = m.get("cor", "#f4f3ef"); rosa = m.get("cor_detalhe", "#f6b9c0")
    d = dict(dim=[L, H, P], eixo="y", cor=c, canto=_g(m, "canto", 9), seg=14, perfil=_g(m, "perfil", [[0, 0, 24], [0, 1, 20], [1, 1, 20], [1, 0, 24]]), tampas=_g(m, "tampas", []),
        papel=_papel(m, dict(face="topo", x=.5, y=.45, larg=lp, comp=54, ang=[90, 108], tipo="foto")),
        det=_det(m, [dict(t="fenda", face="topo", x=.5, y=.45, w=lp + 3, h=4, cor_aro="#8d8e92")],
            _pad(m, "det_padrao", [dict(t="painel", x=.29, y=.58, w=11, h=14, r=5.5, cor=o, brilho=1), dict(t="painel", x=.71, y=.58, w=11, h=14, r=5.5, cor=o, brilho=1),
                dict(t="painel", x=.5, y=.45, w=8, h=5.5, r=2.7, cor="#e88a96"), dict(t="painel", x=.16, y=.39, w=11, h=7, r=3.5, cor=rosa), dict(t="painel", x=.84, y=.39, w=11, h=7, r=3.5, cor=rosa)]),
            _pad(m, "botoes", [dict(t="botao", x=.5, y=.18, w=10, cor="#e3e2de", cor_aro="#a5a5a2")])))
    ore = []
    if m.get("orelhas") is not False:
        w, h = L * .34, A * .42
        for lado in (-1, 1):
            tri = [[0, 0, 2], [.5 + lado * .28, 1, 5], [1, 0, 2]]
            ore.append(dict(dim=[w, h, P * .42], eixo="y", pos=[lado * (L / 2 - w / 2 - 1), -P * .06, A - h], cor=m.get("cor_orelha", c), canto=3.5, perfil=tri, det=[dict(t="painel", x=.5 + lado * .16, y=.62, w=w * .19, h=h * .22, r=2.6, cor=rosa)]))
    return [_principal(m, d)] + ore

def maquininha(m, teclas=True):
    """L,A,P da frente; P = espessura fina; bojo da bobina atrás em cima"""
    L, A, P = _g(m, "dim", [80, 185, 24]); c = m.get("cor", "#26272b"); bj = _g(m, "bojo", [.34, 40]); lp = min(m.get("larg_papel", 57), L * .74); tl = m.get("teclado", teclas)
    th = _g(m, "tela_alt", .34 if tl else .74); tp = m.get("tela_tipo", "pos" if tl else "app")
    ty = _g(m, "tela_y", (.76 if tl else .53))
    corpo = dict(dim=[L, A, P], eixo="y", cor=c, canto=_g(m, "canto", 5), perfil=_g(m, "perfil", [[0, 0, 11], [0, 1, 11], [1, 1, 11], [1, 0, 11]]), seg=12,
        det=_det(m, [dict(t="tela", x=.5, y=ty, w=L * _g(m, "tela_larg", .82 if tl else .88), h=A * th, r=3, tipo=tp, cor=m.get("cor_tela"), moldura=2.2)],
            [dict(t="teclado", x=.5, y=.27, w=L * .84, h=A * .40, cor=m.get("cor_tecla"), cor_g=m.get("cor_digito", "#ffffff"), teclas=m.get("teclas", ["123", "456", "789", "x0o"]))] if tl else []))
    corpo = _principal(m, corpo); ab = bj[0] * A; pb = bj[1]
    bojo = dict(dim=[L, ab, pb], pos=[0, P / 2 + pb / 2 - 4, A - ab + 7], cor=m.get("cor_tampa", c), canto=8, perfil=[[0, 0, 5], [0, 1, 8], [.72, 1, 20], [1, .72, 18], [.55, 0, 14]], seg=12,
        papel=_papel(m, dict(face="topo", x=.5, y=.30, larg=lp, comp=44, ang=[84, 74], tipo="cupom")), det=[dict(t="fenda", face="topo", x=.5, y=.30, w=lp + 4, h=5, serra=1)])
    m.setdefault("inclina", -14); return [corpo, bojo]
def terminal(m): m.setdefault("dim", [78, 205, 20]); return maquininha(m, False)

def escritorio(m, tanque=False, laser=False):
    L, A, P = _g(m, "dim", [400, 175, 320] if not laser else [370, 235, 330]); c = m.get("cor", "#232326"); ct = m.get("cor_tampa", "#2e2f33"); sc = m.get("scanner", not laser)
    mh = .30 if not laser else .26; my = _g(m, "boca_y", .27 if not laser else .30)
    corpo = dict(dim=[L, A, P], cor=c, canto=_g(m, "canto", 11), perfil=_g(m, "perfil", [[0, 0, 12], [0, .62, 14], [.08, 1, 16], [1, 1, 16], [1, 0, 12]] if not laser else [[0, 0, 12], [0, 1, 24], [1, 1, 24], [1, 0, 12]]),
        tampas=_g(m, "tampas", ([dict(reg=[[-.3, .84], [1.3, .84], [1.3, 1.3], [-.3, 1.3]], cor=ct)] if sc else [])),
        recortes=_g(m, "recortes", [dict(face="frente", x=.47, y=my, w=L * .66, h=A * mh, prof=P * .55, r=6)] if not laser else [dict(face="topo", x=.5, y=.40, w=L * .66, h=P * .62, prof=A * .13, r=10, cor=m.get("cor_dentro", "#1a1a1c"))]))
    corpo["det"] = _det(m, _pad(m, "det_padrao", ([dict(t="tela", x=.25, y=.74, w=L * .15, h=A * .13, r=3, tipo="menu")] if not laser else [dict(t="painel", x=.5, y=.20, w=L * .84, h=A * .26, r=8, cor=ct, esp=1.2), dict(t="fenda", x=.5, y=.275, w=L * .30, h=7, aro=0), dict(t="tela", x=.80, y=.86, w=L * .16, h=A * .09, r=3, tipo="lcd")])),
        _pad(m, "botoes", [dict(t="botao", x=(.44 if not laser else .60) + i * .075, y=.74 if not laser else .86, w=14, cor=k, g=g) for i, (k, g) in enumerate((("#4a4b50", "power"), ("#4a4b50", "wifi"), ("#2fa65a", "ok")))] if not laser else [dict(t="botao", x=.64, y=.86, w=15, cor="#2fa65a", g="power")]))
    fora = []
    if not laser:
        by = A * (my - mh / 2)
        fora.append(dict(dim=[L * .60, 7, P * .42], pos=[-L * .03, -P / 2 - P * .10, by + 4], cor=ct, canto=2.5, det=[]))
        if m.get("papel", {}) is not False: fora[-1]["papel"] = dict(face="topo", x=.5, y=.98, larg=min(210, L * .52), comp=P * .46, ang=[4, 0], tipo="a4", dentro=0, dz=5, vira=False)
        if _g(m, "alimentador", True): corpo["papel"] = dict(face="topo", x=.5, y=.90, larg=min(210, L * .52), comp=m.get("alt_folha", 120), ang=[100, 104], tipo="a4", dentro=8)
    else:
        if m.get("papel", {}) is not False: corpo["papel"] = dict(face="topo", x=.5, y=.66, larg=210, comp=P * .52, ang=[14, -3], tipo="a4", dentro=0, vira=False, dz=2, curva=.7)
    if tanque:
        TL, TA, TP = _g(m, "tanque", [L * .22, A * .62, P * .30]); cs = m.get("tintas", ["#1a1a1c", "#1aa3d8", "#e0348c", "#f4c91e"]); n = len(cs)
        fora.append(dict(dim=[TL, TA, TP], pos=[L / 2 - TL / 2 + 3, -P / 2 + TP / 2 - 16, 0], cor=m.get("cor_tanque", ct), canto=6,
            det=[dict(t="painel", x=.5, y=.5, w=TL * .84, h=TA * .70, r=5, cor="#d5d9dc", brilho=.6)] + [dict(t="painel", x=.5 + (i - (n - 1) / 2) * .80 / n, y=.42, w=TL * .80 / n * .72, h=TA * .48, r=2.5, cor=k, brilho=1, esp=2, sobe=1) for i, k in enumerate(cs)]))
        corpo["recortes"][0].update(x=.38, w=L * .56); fora[0]["dim"][0] = L * .52; fora[0]["pos"][0] = -L * .12
        if fora[0].get("papel"): fora[0]["papel"]["larg"] = L * .47
    return [_principal(m, corpo)] + fora
def tanque(m): return escritorio(m, tanque=True)
def laser(m): return escritorio(m, laser=True)

def matricial(m):
    L, A, P = _g(m, "dim", [366, 150, 275]); c = m.get("cor", "#d8d6cf"); lp = m.get("larg_papel", min(240, L * .66))
    d = dict(dim=[L, A, P], cor=c, canto=_g(m, "canto", 9), perfil=_g(m, "perfil", [[0, 0, 8], [0, .42, 12], [.26, .84, 16], [.55, 1, 16], [1, 1, 14], [1, 0, 8]]),
        tampas=_g(m, "tampas", [dict(reg=[[.16, 1.4], [.16, .52], [.30, .66], [.62, .74], [.62, 1.4]], x=[.10, .90], cor=m.get("cor_tampa", "#34363a"), brilho=.8)]),
        papel=_papel(m, dict(face="topo", x=.5, y=.70, larg=lp, comp=150, ang=[82, 122], tipo="formulario", curva=1.2)),
        det=_det(m, [dict(t="fenda", face="topo", x=.5, y=.70, w=lp + 14, h=10)],
            _pad(m, "botoes", [dict(t="botao", x=.70 + i * .075, y=.24, w=20, h=10, r=3, cor=k) for i, k in enumerate(("#7d8086", "#7d8086", "#3f8f5a"))]),
            _pad(m, "leds", [dict(t="led", x=.70 + i * .075, y=.35, w=5, cor=k) for i, k in enumerate(("#28d86a", "#ffb02e", "#28d86a"))])))
    k = [] if m.get("manipulo") is False else [dict(tipo="cil", r=17, comp=20, eixo="x", pos=[L / 2 + 9, P * .06, A * .70], cor=m.get("cor_detalhe", "#2b2c30"), estrias=1.6)]
    return [_principal(m, d)] + k

def fiscal(m):
    """cubinho SAT/MFe: sem papel, fileira de LEDs"""
    L, A, P = _g(m, "dim", [118, 46, 110])
    d = dict(dim=[L, A, P], cor=m.get("cor", "#26272a"), canto=_g(m, "canto", 6), raio=8, perfil=m.get("perfil"),
        tampas=_g(m, "tampas", [dict(reg=[[-.3, .80], [1.3, .80], [1.3, 1.3], [-.3, 1.3]], cor=m.get("cor_tampa"))]),
        det=_det(m, _pad(m, "det_padrao", [dict(t="painel", x=.5, y=.40, w=L * .88, h=A * .46, r=4, cor=m.get("cor_painel", "#0e0e10"), brilho=.6), dict(t="painel", face="topo", x=.5, y=.52, w=L * .60, h=P * .44, r=5, cor=m.get("cor_detalhe", "#e9e9e6")), dict(t="grade", face="direita", x=.5, y=.40, w=P * .5, n=3, passo=6)]),
            _pad(m, "leds", [dict(t="led", x=.18 + i * .16, y=.40, w=6, cor=k) for i, k in enumerate(("#28d86a", "#28d86a", "#ffb02e", "#3a8bff", "#ff4a3a"))])))
    return [_principal(m, d)]

def mesa(m):
    """mesa livre: perfil + corte da tampa + saida (y no topo) + tudo o mais em botoes/leds/det. Sem padrões escondidos."""
    L, A, P = _g(m, "dim", [145, 146, 195]); lp = m.get("larg_papel", min(80, L * .56)); sy = _g(m, "saida", .2); cp = _g(m, "corte", [sy + .04, .60])
    d = dict(dim=[L, A, P], cor=m.get("cor", "#1c1c1e"), canto=_g(m, "canto", 6), brilho=m.get("brilho", 0), seg=m.get("seg", 12), perfil=_g(m, "perfil", [[0, 0, 5], [0, 1, 9], [1, 1, 9], [1, 0, 5]]),
        tampas=_g(m, "tampas", [dict(reg=[[cp[0], 1.3], [cp[0], cp[1]], [1.3, cp[1]], [1.3, 1.3]], cor=m.get("cor_tampa"))]),
        papel=_papel(m, dict(face="topo", x=.5, y=sy, larg=lp, comp=80, ang=[78, 104], tipo="cupom")),
        det=_det(m, [dict(t="fenda", face="topo", x=.5, y=sy, w=lp + 6, h=6, serra=1, cor_aro=m.get("cor_fenda", "#1c1c1e"))]))
    return [_principal(m, d)]

def portatil_deitada(m):
    """portátil deitada (A = altura real): tampa do rolo atrás, papel sobe na borda da tampa, botões na faixa da frente"""
    L, A, P = _g(m, "dim", [112, 52, 122]); lp = min(m.get("larg_papel", 80), L * .78); sy = _g(m, "saida", .36); fy = sy * .50
    d = dict(dim=[L, A, P], cor=m.get("cor", "#1b1b1d"), canto=_g(m, "canto", 9), seg=12, perfil=_g(m, "perfil", [[0, 0, 9], [0, .58, 12], [sy - .04, .96, 14], [.62, 1, 30], [1, .90, 18], [1, 0, 9]]),
        tampas=_g(m, "tampas", [dict(reg=[[sy + .02, 1.5], [sy + .02, .42], [1.3, .42], [1.3, 1.5]], x=m.get("tampa_x", [-.2, 1.2]), cor=m.get("cor_tampa"))]),
        papel=_papel(m, dict(face="topo", x=.5, y=sy, larg=lp, comp=62, ang=[84, 106], tipo="cupom")),
        det=_det(m, [dict(t="fenda", face="topo", x=.5, y=sy, w=lp + 4, h=5, serra=1)],
            _pad(m, "botoes", [dict(face="topo", x=.24, y=fy, w=14, cor="#3a3b40", g="power", t="botao"), dict(face="topo", x=.76, y=fy, w=14, cor="#3a3b40", g="feed", t="botao")]),
            _pad(m, "leds", [dict(t="led", face="topo", x=.46, y=fy, w=4.5, cor="#28d86a"), dict(t="led", face="topo", x=.56, y=fy, w=4.5, cor="#3a8bff")])))
    return [_principal(m, d)]

FORMAS = {"mesa": mesa, "portatil-deitada": portatil_deitada, "mesa80-frente": mesa80_frente, "mesa80-topo": mesa80_topo, "mesa58": mesa58, "portatil58": portatil, "portatil80": portatil80, "etiqueta-mesa": etiqueta_mesa, "etiqueta-envio": etiqueta_envio,
    "etiqueta-retro": etiqueta_retro, "etiqueta-bastao": etiqueta_bastao, "etiqueta-compacta": etiqueta_compacta, "mini-foto": mini_foto, "gatinho": gatinho, "maquininha": maquininha, "terminal": terminal,
    "tinta": escritorio, "tanque": tanque, "laser": laser, "matricial": matricial, "fiscal": fiscal}

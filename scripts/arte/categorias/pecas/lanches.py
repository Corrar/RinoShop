from kit import *
def monta(cam):
    mira(cam, 17); g = vazio(rot=(0, -5, 0)); rnd = random.Random(3)
    pao = mat("", rough=.34, coat=.35, coat_rough=.25, sss=.12, sss_cor=(1, .5, .2), degrade=("#F6C679", "#C46A18"), cor2="#A4500F", mancha=1.3, contraste=1.1, bump=.12, bump_esc=9)
    miolo = mat("#FFE9BE", rough=.8, sss=.2, bump=.5, bump_esc=18)
    # pão de baixo
    torno([(0, 0), (.95, 0), (1.12, .05), (1.2, .18), (1.2, .3), (1.16, .4)], pao, pai=g); torno([(1.17, .39), (1.12, .43), (0, .43)], miolo, pai=g)
    # carne
    carne = mat("#6B2F16", rough=.42, coat=.5, coat_rough=.22, cor2="#38160A", mancha=5, contraste=.5, bump=.9, bump_esc=9, sss=.05)
    relevo(torno([(0, 0), (1.1, 0), (1.26, .08), (1.3, .2), (1.26, .33), (1.1, .4), (0, .4)], carne, at=(0, 0, .5), pai=g, sub=0), .13, .22, 3, 2)
    # queijo derretido: quadrado que cai pelas bordas
    qj = mat("#FFB41C", rough=.3, coat=.4, sss=.25, sss_cor=(1, .5, .1))
    def queijo(u, v):
        x, y = (u - .5) * 2.5, (v - .5) * 2.5; r = math.hypot(x, y); q = max(0, r - 1.17); return (x * (1 - .16 * q), y * (1 - .16 * q), -1.15 * q ** 1.15 + .012 * math.sin(5 * x) * math.cos(4 * y))
    superficie(queijo, 28, 28, qj, .055, at=(0, 0, .95), rot=(0, 0, 33), pai=g)
    # tomate
    tom = mat("#E3281A", rough=.2, coat=.7, sss=.3, sss_cor=(1, .2, .1), cor2="#F2593B", mancha=4)
    for a in (212, 274, 336, 80): torno([(0, 0), (.62, 0), (.69, .05), (.69, .12), (.62, .17), (0, .17)], tom, at=(.68 * math.cos(R(a)), .68 * math.sin(R(a)), 1.0), rot=(rnd.uniform(-3, 3), 3, 0), pai=g, n=48)
    # alface crespa
    alf = mat("#7CC52B", rough=.38, coat=.25, sss=.35, sss_cor=(.5, 1, .2), cor2="#4E9B17", mancha=2.5, contraste=.7, bump=.25, bump_esc=7)
    def folha(u, v):
        a, r = 2 * math.pi * u, .35 + 1.03 * v; w = v ** 2.2; k = 1 + .05 * math.sin(3 * a + 1)
        return (r * k * math.cos(a), r * k * math.sin(a), w * (.085 * math.sin(19 * a + .6 * math.sin(3 * a)) + .06 * math.sin(31 * a + 2)) - .1 * w)
    superficie(folha, 300, 10, alf, .03, at=(0, 0, 1.29), pai=g)
    # pão de cima com gergelim
    topo = [(1.14, 0), (1.24, .06), (1.28, .18), (1.25, .36), (1.13, .58), (.9, .78), (.58, .91), (.28, .96), (0, .97)]
    torno([(0, .02), (1.1, .02), (1.14, 0)], miolo, at=(0, 0, 1.33), pai=g); o = torno(topo, pao, at=(0, 0, 1.33), pai=g, sub=2); relevo(o, .035, .9, 1, 5, 0)
    gerg = torno([(0, 0), (.03, .008), (.046, .03), (.042, .06), (.022, .1), (0, .115)], mat("#FFF3D2", rough=.4, sss=.2), n=14, sub=1); pts = []
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); ev = o.evaluated_get(dg)
    for _ in range(6000):
        a, r = rnd.uniform(0, 2 * math.pi), 1.14 * math.sqrt(rnd.random()); ok, q, n, _i = ev.ray_cast(Vector((r * math.cos(a), r * math.sin(a), 3)), Vector((0, 0, -1)))
        if ok and all((q - w[0]).length > .2 + .07 * r for w in pts): pts.append((q, n))
    for q, n in pts:
        t = n.cross(Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), .2))).normalized(); copia(gerg, q + n * .012 - t * .05 + Vector((0, 0, 1.33)), alinha(t, rnd.uniform(0, 6)), g)
    bpy.data.objects.remove(gerg)

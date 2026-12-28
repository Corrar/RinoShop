from kit import *
from skimage.measure import points_in_poly

def estrela2d(r, dentro=.56, arred=.16, giro=0., n=260):
    """estrela de pontas redondas: (eixo, distância com sinal, altura inflada de membrana 0..1)"""
    from scipy.ndimage import distance_transform_edt as edt
    e = np.linspace(-1.35 * r, 1.35 * r, n); h = e[1] - e[0]; X, Z = np.meshgrid(e, e, indexing="ij")
    P = [((r - arred) * (1 if k % 2 == 0 else dentro) * math.sin(math.pi * k / 5 + R(giro)), (r - arred) * (1 if k % 2 == 0 else dentro) * math.cos(math.pi * k / 5 + R(giro))) for k in range(10)]
    # supersampling do contorno + dilatação = pontas redondas; abrir/fechar amacia os vales
    m = points_in_poly(np.c_[X.ravel(), Z.ravel()], P).reshape(n, n); d = gaussian_filter((edt(~m) - edt(m)) * h, 1.5) - arred; v = .10 * r
    m = d < v; d = gaussian_filter((edt(~m) - edt(m)) * h, 1.5) + v; m = d < 0
    # membrana (Poisson): o volume sai macio do meio até a borda
    from scipy.sparse import coo_matrix; from scipy.sparse.linalg import spsolve
    I = -np.ones((n, n), int); I[m] = np.arange(m.sum()); a, b = np.nonzero(m); N = len(a); L, C, V = [np.arange(N)], [np.arange(N)], [np.full(N, 4.)]
    for p, q in ((1, 0), (-1, 0), (0, 1), (0, -1)): j = I[a + p, b + q]; k = j >= 0; L.append(np.nonzero(k)[0]); C.append(j[k]); V.append(np.full(k.sum(), -1.))
    H = np.zeros((n, n)); H[m] = spsolve(coo_matrix((np.concatenate(V), (np.concatenate(L), np.concatenate(C))), (N, N)).tocsc(), np.ones(N)); H /= H.max()
    H = np.where(m, H, -np.maximum(d, 0) * 3 / r); return e, d, gaussian_filter(H, 1.5)

def estrela(r, gordura, material, n=150, dentro=.56, arred=.16, **k):
    """estrela inflada como balão, em pé, frente em -Y"""
    e, d, H = estrela2d(r, dentro, arred); s = (len(e) - 1) / (e[-1] - e[0])
    def f(X, Y, Z):
        h = map_coordinates(H, [(X[:, 0, :] - e[0]) * s, (Z[:, 0, :] - e[0]) * s], order=1, mode="nearest")[:, None, :]
        return (Y / gordura) ** 2 - h
    return sdf(f, (-r * 1.05, -gordura, -r * 1.05), (r * 1.05, gordura, r * 1.05), material, n, 1., **k)

def monta(cam):
    mira(cam, 17, 0)
    verm = mat("", rough=.27, coat=.35, coat_rough=.12, spec=.4, degrade=("#D01A06", "#F2250C"))   # base mais funda que a marca: a luz do estúdio clareia até "#FA3D28"
    ama = mat("", rough=.25, coat=.4, coat_rough=.11, spec=.4, degrade=("#FFB800", "#FFD30A"), emit=.10)
    creme = mat("#FFF5E0", rough=.34, coat=.4, coat_rough=.16, sss=.08, sss_cor=(1, .8, .6), emit=.05)
    g = vazio((0, 0, 0), (0, 1, 23))
    W, H, T, q, b = 1.52, 1.26, .56, .70, .34   # meia largura, meia altura, meia espessura, raio do canto, raio da borda
    def balao(X, Y, Z):
        a, c = np.abs(X) - W + q, np.abs(Z) - H + q; d = np.hypot(np.maximum(a, 0), np.maximum(c, 0)) + np.minimum(np.maximum(a, c), 0) - q
        # pontinha: cone redondo que desce para a esquerda
        A, B, ra, rb = np.array((-.70, -.80)), np.array((-1.26, -1.80)), .46, .15; u = B - A; t = np.clip(((X - A[0]) * u[0] + (Z - A[1]) * u[1]) / (u @ u), 0, 1)
        d = smin(d, np.hypot(X - A[0] - t * u[0], Z - A[1] - t * u[1]) - (ra + (rb - ra) * t), .22)
        esp = T + .07 * np.clip(-d / .9, 0, 1) ** .8 - .30 * np.clip((-H + .15 - Z) / .75, 0, 1) ** 1.2   # leve almofada; a pontinha afina também na espessura
        p, r = d + b, np.abs(Y) - esp + b; return np.hypot(np.maximum(p, 0), np.maximum(r, 0)) + np.minimum(np.maximum(p, r), 0) - b
    sdf(balao, (-W, -.68, -2.05), (W, .68, H), verm, 190, 1., pai=g)
    for x, z in ((-.76, .50), (.20, .50)): estrela(.44, .20, creme, 70, arred=.07, at=(x, -T - .04, z), pai=g)
    s = vazio((1.12, -.76, -.88), (0, 0, 14)); estrela(1.30, .64, ama, 170, arred=.24, at=(0, 0, 0), rot=(0, 9, 0), pai=s)

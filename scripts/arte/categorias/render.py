# Figuras 3D das categorias. O ambiente é o mesmo de ../atalhos.py (bpy, scikit-image, scipy), mais Pillow.
# python render.py <slug> <tamanho> <amostras>   (as do app: 528 64)
# Sai em out/: <slug>.png, a prova nos dois temas e <slug>.webp, que vai para public/icons/categoria-<slug>.webp (as peças perfil-*: public/icons/<slug>.webp)
import sys, importlib.util, fcntl, time, os
H = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, H); import kit
slug, tam, am = sys.argv[1], int((sys.argv[2:] or [300])[0]), int((sys.argv[3:] or [48])[0]); random = kit.random; random.seed(7)
# no máximo 2 renders ao mesmo tempo na máquina
vagas = [open(f"{H}/.vaga{i}", "w") for i in (0, 1)]; dono = None
while dono is None:
    for v in vagas:
        try: fcntl.flock(v, fcntl.LOCK_EX | fcntl.LOCK_NB); dono = v; break
        except OSError: pass
    else: time.sleep(.4)
os.makedirs(f"{H}/out", exist_ok=True); t = time.time(); sc, cam = kit.cena(tam, am); kit.mira(cam)
s = importlib.util.spec_from_file_location(slug, f"{H}/pecas/{slug}.py"); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); m.monta(cam)
kit.enquadra(sc, cam); o = f"{H}/out/{slug}.png"; sc.render.filepath = o; kit.bpy.ops.render.render(write_still=True)
# prova: grande no claro e no escuro + tamanho real do app (33 e 46 px ampliados não, tamanho real x2)
from PIL import Image
i = Image.open(o).convert("RGBA"); i.resize((264, 264), 1).save(f"{H}/out/{slug}.webp", quality=88, method=6); g = i.resize((300, 300), 1); p = Image.new("RGB", (760, 320), "#ffffff"); p.paste("#1c1c1e", (320, 0, 640, 320)); p.paste("#f4f3f0", (640, 0, 760, 320)); p.paste(g, (10, 10), g); p.paste(g, (330, 10), g)
for k, (x, y) in ((66, (667, 30)), (92, (654, 130)), (44, (678, 250))): q = i.resize((k, k), 1); p.paste(q, (x, y), q)
p.save(f"{H}/out/{slug}_prova.png"); print(f"ok {slug} {time.time() - t:.0f}s -> out/{slug}_prova.png")

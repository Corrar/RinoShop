#!/usr/bin/env python3
"""KIT de impressoras. Uso (python normal):
  python3 kit.py modelos.json                 -> renderiza todos em ./saida/<id>.webp
  python3 kit.py modelos.json --so id1,id2    -> só esses
  opções: --pasta DIR  --lote N (modelos por chamada do Blender)  --amostras N  --folha arq.jpg  --so-folha
Dentro do Blender o próprio arquivo é chamado de novo com  -- json pasta_tmp amostras ids"""
import sys, os, json, math, time
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI)
RES, SAIDA, OCUPA = int(os.environ.get("KIT_RES", 768)), 384, .86   # KIT_RES=384 = rascunho

def no_blender():
    import bpy
    from mathutils import Vector
    import motor, formas
    a = sys.argv[sys.argv.index("--") + 1:]; mods = {m["id"]: m for m in json.load(open(a[0]))}; tmp = a[1]; S = int(a[2]); ids = a[3].split(",")
    def luz(n, loc, tam, e, cor=(1, 1, 1), alvo=(0, 0, 3)):
        l = bpy.data.lights.new(n, 'AREA'); l.energy = e; l.color = cor; l.shape = 'RECTANGLE'; l.size, l.size_y = tam
        o = bpy.data.objects.new(n, l); bpy.context.scene.collection.objects.link(o); o.location = loc; o.rotation_euler = (Vector(alvo) - o.location).to_track_quat('-Z', 'Y').to_euler(); return o
    def um(i):
        t0 = time.time(); bpy.ops.wm.read_factory_settings(use_empty=True); motor._M.clear(); sc = bpy.context.scene; m = json.loads(json.dumps(mods[i]))
        sc.render.engine = 'CYCLES'; c = sc.cycles; c.samples = S; c.use_adaptive_sampling = True; c.adaptive_threshold = .02; c.use_denoising = False; c.max_bounces = 5; c.diffuse_bounces = 3; c.glossy_bounces = 3
        c.caustics_reflective = c.caustics_refractive = False; c.blur_glossy = 1; c.sample_clamp_indirect = 3
        r = sc.render; r.threads_mode = 'FIXED'; r.threads = 3; r.film_transparent = True; r.resolution_x = r.resolution_y = RES; r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'
        sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'
        w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; b = w.node_tree.nodes['Background']; b.inputs[0].default_value = (.93, .96, 1, 1); b.inputs[1].default_value = .42
        spec = {"pecas": formas.FORMAS[m["forma"]](m) + (m.get("pecas_extra") or []), "inclina": m.get("inclina", 0)}
        raiz, objs = motor.monta(spec)
        vs = [v.co for o in objs for v in o.data.vertices]; mn = Vector([min(v[k] for v in vs) for k in range(3)]); mx = Vector([max(v[k] for v in vs) for k in range(3)])
        s = 10 / (mx - mn).length; ce = (mn + mx) / 2; raiz.scale = (s, s, s); raiz.location = (-ce.x * s, -ce.y * s, 0); alvo = Vector((0, 0, ce.z * s))
        az, el, D = math.radians(30), math.radians(25), 46
        cd = bpy.data.cameras.new("c"); cam = bpy.data.objects.new("c", cd); sc.collection.objects.link(cam); sc.camera = cam
        cam.location = alvo + Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el))) * D; cam.rotation_euler = (alvo - cam.location).to_track_quat('-Z', 'Y').to_euler()
        bpy.context.view_layer.update(); mi = cam.matrix_world.inverted() @ raiz.matrix_world; X = []; Y = []
        for v in vs: q = mi @ v; X.append(q.x / -q.z); Y.append(q.y / -q.z)
        amp = max(max(X) - min(X), max(Y) - min(Y)); cd.lens = 36 * OCUPA / amp; k = cd.lens / 36; cd.shift_x = (max(X) + min(X)) / 2 * k; cd.shift_y = (max(Y) + min(Y)) / 2 * k
        lum = sum(motor.hexlin(spec['pecas'][0]['cor'])) / 3; kd = 1.0 if lum > .3 else (1.5 if lum < .08 else 1.25)   # corpo escuro recebe mais luz
        # estúdio: principal alta à esquerda, topo, preenchimento à direita, contraluz nas duas bordas
        luz("chave", (-11, -13, 15), (11, 11), 1350 * kd ** .5, (1, .985, .96)); luz("topo", (1, 3, 18), (12, 9), 560 * kd ** 2)
        luz("dir", (15, -5, 6), (3.5, 10), 230 * kd ** .5, (.95, .97, 1)); luz("contra_e", (-9, 11, 9), (4, 9), 480 * kd ** 1.6); luz("contra_d", (10, 12, 10), (4, 9), 480 * kd ** 1.6)
        bpy.ops.mesh.primitive_plane_add(size=120, location=(0, 0, -.004)); ch = bpy.context.active_object; ch.is_shadow_catcher = True
        r.filepath = os.path.join(tmp, i + "_a.png"); bpy.ops.render.render(write_still=True)
        # máscara do objeto sem a sombra
        ch.hide_render = True; c.samples = 6; c.max_bounces = 0; em = bpy.data.materials.new("e"); em.use_nodes = True; nt = em.node_tree; nt.nodes.clear(); e = nt.nodes.new('ShaderNodeEmission'); o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(e.outputs[0], o.inputs[0]); bpy.context.view_layer.material_override = em
        r.filepath = os.path.join(tmp, i + "_m.png"); bpy.ops.render.render(write_still=True)
        print(f"@@ {i} {time.time() - t0:.1f}s", flush=True)
    import traceback
    for i in ids:
        try: um(i)
        except Exception as e: print(f"@@ ERRO {i}: {e!r} em {traceback.extract_tb(e.__traceback__)[-1]}", flush=True)

def pos(tmp, i, destino):
    """sombra mais leve + fio de borda que aparece em fundo claro e escuro + webp"""
    import numpy as np
    from PIL import Image, ImageFilter
    a = np.asarray(Image.open(f"{tmp}/{i}_a.png").convert("RGBA")).astype(np.float32) / 255; mk = np.asarray(Image.open(f"{tmp}/{i}_m.png").convert("RGBA"))[..., 3].astype(np.float32) / 255
    f = RES // SAIDA; red = lambda x: x.reshape(SAIDA, f, SAIDA, f, -1).mean((1, 3))
    yy, xx = np.mgrid[0:RES, 0:RES] / (RES - 1); bd = np.minimum(np.minimum(xx, 1 - xx), np.minimum(yy, 1 - yy)); vin = np.clip(bd / .14, 0, 1); vin = (vin * vin * (3 - 2 * vin))[..., None]
    A = a[..., 3:]; M = mk[..., None]; rgb = a[..., :3]
    obj = np.minimum(M, A); som = np.clip(A - obj, 0, 1) * (1 - M)      # sombra suave
    som = np.clip(som, 0, 1); som = som * np.clip(som / .30, 0, 1) * .62 * vin      # só a sombra de contato
    pre = red(rgb * obj); al = red(obj); sm = red(som)
    sm = np.asarray(Image.fromarray((sm[..., 0] * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2.2))).astype(np.float32)[..., None] / 255
    col = np.where(al > 1e-3, pre / np.maximum(al, 1e-3), 0)
    # fio de borda: cinza médio, 1–1.5 px para dentro
    mi = Image.fromarray((al[..., 0] * 255).astype(np.uint8)); er = np.asarray(mi.filter(ImageFilter.GaussianBlur(1.3))).astype(np.float32)[..., None] / 255
    borda = np.clip((1 - er) * 2, 0, 1); lum = col.mean(-1, keepdims=True); forca = np.where(lum < .45, .50, .38)
    alvo = np.where(lum < .45, .56, .50); col = col * (1 - borda * forca) + alvo * borda * forca
    sm = sm * (1 - al); at = al + sm; cor = np.where(at > 1e-3, (col * al + sm * .05) / np.maximum(at, 1e-3), 0)
    im = Image.fromarray((np.clip(np.concatenate([cor, at], -1), 0, 1) * 255 + .5).astype(np.uint8), "RGBA")
    p = os.path.join(destino, i + ".webp")
    for q in (86, 80, 74, 68, 62):
        im.save(p, "WEBP", quality=q, alpha_quality=96, method=6)
        if os.path.getsize(p) <= 14 * 1024: break
    return os.path.getsize(p), q

def folha(ids, pasta, arq, G=300):
    from PIL import Image, ImageDraw, ImageFont
    n = len(ids); nc = min(5, n); nl = -(-n // nc); H = nl * (G + 18); Hp = (-(-n // 14)) * 84 + 12; W = nc * G
    im = Image.new("RGB", (W * 2, H + Hp), "#fdfdfb"); d = ImageDraw.Draw(im); d.rectangle((W, 0, 2 * W, H + Hp), fill="#1c1c1a"); fo = ImageFont.load_default(13)
    for k, i in enumerate(ids):
        g = Image.open(f"{pasta}/{i}.webp").convert("RGBA")
        for lado in (0, 1):
            x, y = lado * W + (k % nc) * G, (k // nc) * (G + 18); t = g.resize((G - 10, G - 10), Image.LANCZOS); im.paste(t, (x + 5, y + 2), t); d.text((x + 8, y + G), i, fill="#666" if not lado else "#aaa", font=fo)
            t = g.resize((64, 64), Image.LANCZOS); X, Y = lado * W + 10 + (k % 14) * (W - 20) // 14, H + 8 + (k // 14) * 84; d.rounded_rectangle((X - 4, Y - 4, X + 68, Y + 68), 10, fill="#ffffff" if not lado else "#2a2a28"); im.paste(t, (X, Y), t)
    im.save(arq, quality=90)

def principal():
    import argparse, subprocess
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); ap.add_argument("json"); ap.add_argument("--so"); ap.add_argument("--pasta", default=AQUI + "/saida"); ap.add_argument("--lote", type=int, default=3); ap.add_argument("--amostras", type=int, default=44); ap.add_argument("--folha"); ap.add_argument("--so-folha", action="store_true"); ap.add_argument("--so-pos", action="store_true")
    a = ap.parse_args(); mods = json.load(open(a.json)); todos = [m["id"] for m in mods]; ids = a.so.split(",") if a.so else todos; tmp = AQUI + "/tmp"; import re; src = open(AQUI + "/formas.py").read(); ok = set(re.findall(r'm(?:\.get\(|, |\[|\.setdefault\()"(\w+)"', src)) | {"id", "forma", "pecas_extra", "inclina", "nome", "obs"}
    for m in mods:
        ruins = [k for k in m if k not in ok]
        if ruins: print(f"aviso: {m['id']}: campos desconhecidos (ignorados): {ruins}")
    if len(set(todos)) != len(todos): sys.exit("ids repetidos no json")
    os.makedirs(tmp, exist_ok=True); os.makedirs(a.pasta, exist_ok=True); falhas = []
    if not a.so_folha:
        for k in range(0, len(ids), a.lote):
            lt = ids[k:k + a.lote]
            if not a.so_pos:
                for i in lt:
                    for s in "am":
                        if os.path.exists(f"{tmp}/{i}_{s}.png"): os.remove(f"{tmp}/{i}_{s}.png")
                p = subprocess.run(["/usr/bin/blender", "-b", "-t", "3", "-P", os.path.abspath(__file__), "--", os.path.abspath(a.json), tmp, str(a.amostras), ",".join(lt)], capture_output=True, text=True); s = p.stdout + p.stderr
                print("\n".join(l for l in s.splitlines() if l.startswith("@@") or "Error" in l or l.startswith("  File")), flush=True)
            for i in lt:
                if os.path.exists(f"{tmp}/{i}_m.png"): b, q = pos(tmp, i, a.pasta); print(f"{i}.webp {b / 1024:.1f} KB q{q}", flush=True)
                else: falhas.append(i)
    if falhas: print("FALHARAM:", ",".join(falhas))
    if a.folha: folha([i for i in ids if os.path.exists(f"{a.pasta}/{i}.webp")], a.pasta, a.folha)

if __name__ == "__main__":
    try: import bpy; dentro = True
    except ImportError: dentro = False
    no_blender() if dentro else principal()

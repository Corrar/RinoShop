"use client";

import { shrinkForUpload } from "@/lib/image-render";
import { NAME_BATCH, NAME_SIDE } from "@/lib/piece-names/limits";
import type { NamesAnswer } from "@/lib/piece-names/handle";
import { MAX_UPLOAD_BYTES, UPLOAD_TOO_BIG, uploadPlan } from "@/lib/upload-limits";
import { uploadQueue } from "./queue";

/** Caminho das fotos no aparelho: miniatura, redução, envio de 3 em 3 e o pedido dos nomes. */

/** `blocked` = o motivo vale para todas (limite de envios, sessão vencida) */
export type PhotoState = { busy?: boolean; error?: string; blocked?: boolean; thumb?: string };
export type FlowHooks = {
  photo: (key: string, patch: PhotoState) => void;
  uploaded: (key: string, url: string) => void;
  named: (names: ReadonlyMap<string, string>) => void;
};

const AT_ONCE = 3;
/** foto acima disto diminui antes de subir: são muitas, e quase sempre na internet do celular */
const LIGHT = 700_000;
/** um pouco mais que o prazo do servidor */
const NAMES_WAIT = 40_000;
const OFFLINE = "Sem internet.";

/** `stop` = as outras também não subiriam agora; `offline` = a rede caiu */
class UploadFail extends Error {
  constructor(message: string, readonly stop = false, readonly offline = false) {
    super(message);
  }
}

/** Miniatura em JPEG: aparece na lista e serve para sugerir o nome. Foto que o aparelho não abre: sem miniatura */
async function thumbOf(file: File): Promise<string | undefined> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  if (!bmp) return undefined;
  try {
    const s = Math.min(1, NAME_SIDE / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bmp.width * s));
    canvas.height = Math.max(1, Math.round(bmp.height * s));
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;
    // fundo branco: PNG transparente vira JPEG sem fundo preto
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.75);
  } finally {
    bmp.close();
  }
}

async function send(file: File): Promise<string> {
  const plan = uploadPlan(file, false);
  if (plan.kind === "error") throw new UploadFail(plan.message);
  let blob: Blob = file;
  if (plan.kind === "shrink" || (file.size > LIGHT && file.type !== "image/gif"))
    blob = await shrinkForUpload(file).catch(() => {
      if (plan.kind === "direct") return file;
      throw new UploadFail("Não consegui abrir esta foto. Tente outra (JPG ou PNG).");
    });
  if (blob.size > MAX_UPLOAD_BYTES) throw new UploadFail(UPLOAD_TOO_BIG);
  const body = new FormData();
  body.append("file", blob, blob === file ? file.name : `foto.${blob.type.split("/")[1] ?? "webp"}`);
  const res = await fetch("/api/upload", { method: "POST", body }).catch(() => {
    throw new UploadFail(navigator.onLine ? "A foto não subiu." : OFFLINE, false, true);
  });
  const json = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
  if (res.ok && json?.url) return json.url;
  throw new UploadFail(json?.error ?? "A foto não subiu.", [401, 403, 429].includes(res.status));
}

export function photoFlow({ photo, uploaded, named }: FlowHooks) {
  const files = new Map<string, File>();
  const thumbs = new Map<string, string>();
  /** pararam porque a rede caiu: sobem sozinhas quando ela volta */
  const cut = new Set<string>();
  let unnamed: string[] = [];
  let asking: AbortController | null = null;
  let off = false;
  let later = Promise.resolve();

  /** Barrada antes da vez dela: a miniatura vem depois, uma por vez, para a pessoa reconhecer a peça */
  function showLater(key: string) {
    later = later.then(async () => {
      const file = files.get(key);
      const thumb = file && !thumbs.has(key) ? await thumbOf(file).catch(() => undefined) : undefined;
      if (thumb && files.has(key)) photo(key, { thumb });
    });
  }

  /** Um lote por vez, sem segurar nada: a lista já tem o nome da seção */
  async function askNames() {
    if (off || asking || !unnamed.length || (unnamed.length < NAME_BATCH && queue.left() > 0)) return;
    const keys = unnamed.slice(0, NAME_BATCH);
    unnamed = unnamed.slice(NAME_BATCH);
    const ctrl = (asking = new AbortController());
    const timer = setTimeout(() => ctrl.abort(), NAMES_WAIT);
    try {
      const res = await fetch("/api/nomear-pecas", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ photos: keys.map((k) => thumbs.get(k)) }), signal: ctrl.signal });
      const json = (await res.json().catch(() => null)) as Partial<NamesAnswer> | null;
      if (!res.ok || json?.off) off = true;
      const names = Array.isArray(json?.names) ? json.names : [];
      const found = new Map(keys.flatMap((k, i) => (typeof names[i] === "string" ? [[k, names[i]] as const] : [])));
      if (found.size) named(found);
    } catch {
      // sem internet ou demorou: fica o nome da seção
    } finally {
      clearTimeout(timer);
      asking = null;
      for (const k of keys) thumbs.delete(k);
    }
    void askNames();
  }

  const queue = uploadQueue<File, string>({
    size: AT_ONCE,
    run: async (file, key) => {
      const thumb = await thumbOf(file);
      if (thumb && files.has(key)) {
        thumbs.set(key, thumb);
        photo(key, { thumb });
      }
      return send(file);
    },
    onDone: (key, url) => {
      files.delete(key);
      uploaded(key, url);
      photo(key, { busy: false });
      if (thumbs.has(key)) unnamed.push(key);
      void askNames();
    },
    onFail: (key, e) => {
      if (e instanceof UploadFail && e.offline) cut.add(key);
      const blocked = e instanceof UploadFail && e.stop;
      photo(key, { busy: false, error: e instanceof UploadFail ? e.message : "A foto não subiu.", blocked });
      if (blocked) showLater(key);
      void askNames();
      return blocked;
    },
  });

  const add = (key: string, file: File) => {
    files.set(key, file);
    cut.delete(key);
    photo(key, { busy: true, error: undefined, blocked: undefined });
    queue.add(key, file);
  };
  return {
    add,
    /** false = o arquivo não está mais aqui (a lista voltou do rascunho): é preciso escolher a foto */
    retry(key: string): boolean {
      const file = files.get(key);
      if (file) add(key, file);
      return file != null;
    },
    /** a internet voltou */
    resume() {
      for (const key of [...cut]) {
        const file = files.get(key);
        if (file) add(key, file);
      }
    },
    drop(key: string) {
      queue.drop(key);
      files.delete(key);
      thumbs.delete(key);
      cut.delete(key);
      unnamed = unnamed.filter((k) => k !== key);
    },
    /** a tela fechou: a sugestão não serve mais */
    stop: () => asking?.abort(),
  };
}

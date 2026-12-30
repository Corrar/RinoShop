"use client";

import { shrinkForUpload } from "@/lib/image-render";
import { MAX_NAME_IMAGE, NAME_BATCH, NAME_SIDE } from "@/lib/piece-names/limits";
import { MAX_NAME_SECTIONS, type NamesAnswer } from "@/lib/piece-names/types";
import { MAX_UPLOAD_BYTES, UPLOAD_TOO_BIG, uploadPlan } from "@/lib/upload-limits";
import type { Reading } from "./join";
import { uploadQueue } from "./queue";

/** Caminho das fotos no aparelho: miniatura, redução, envio de 3 em 3 e a leitura do ajudante. */

/** `blocked` = o motivo vale para todas (limite de envios, sessão vencida) */
export type PhotoState = { busy?: boolean; error?: string; blocked?: boolean; thumb?: string };
export type FlowHooks = {
  photo: (key: string, patch: PhotoState) => void;
  uploaded: (key: string, url: string) => void;
  read: (readings: Reading[]) => void;
  /** `on` = ainda há foto para ler, da escolha até a última leitura; `late` = parou de andar: a tela não espera mais */
  reading: (on: boolean, late: boolean) => void;
};

const AT_ONCE = 3;
/** foto acima disto diminui antes de subir: são muitas, e quase sempre na internet do celular */
const LIGHT = 700_000;
/** o prazo do servidor e mais o envio das miniaturas na internet do celular */
const NAMES_WAIT = 60_000;
/** sem foto nova enviada nem lote lido neste tempo, a barra de baixo se solta */
const PATIENCE = 20_000;
const OFFLINE = "Sem internet.";

/** `stop` = as outras também não subiriam agora; `offline` = a rede caiu */
class UploadFail extends Error {
  constructor(message: string, readonly stop = false, readonly offline = false) {
    super(message);
  }
}

/** Miniatura em JPEG: aparece na lista e é o que o ajudante lê. Foto que o aparelho não abre: sem miniatura */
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

/** `sections` = as seções da tela, para o ajudante escolher uma; `reads` = a leitura está ligada */
export function photoFlow({ photo, uploaded, read, reading }: FlowHooks, sections: readonly string[] = [], reads = true) {
  const files = new Map<string, File>();
  const thumbs = new Map<string, string>();
  /** pararam porque a rede caiu: sobem sozinhas quando ela volta */
  const cut = new Set<string>();
  /** as fotos para ler, na ordem em que a pessoa escolheu: frente e costas costumam vir seguidas */
  const order: string[] = [];
  const sent = new Set<string>();
  const asked = new Set<string>();
  let asking: AbortController | null = null;
  let off = !reads;
  /** a tela fechou */
  let gone = false;
  let later = Promise.resolve();
  let late = false;
  let quiet: ReturnType<typeof setTimeout> | undefined;

  const isNew = (k: string) => !asked.has(k) && sent.has(k) && thumbs.has(k);
  /** Diz à tela se ainda há o que ler e recomeça a contar a demora. `fresh` = foto nova: vale esperar de novo */
  function tell(fresh = false) {
    if (gone) return;
    clearTimeout(quiet);
    const on = !off && (asking !== null || order.some((k) => isNew(k) || (!asked.has(k) && queue.has(k))));
    if (fresh || !on) late = false;
    if (on && !late) quiet = setTimeout(() => reading(true, (late = true)), PATIENCE);
    reading(on, late);
  }

  /** Barrada antes da vez dela: a miniatura vem depois, uma por vez, para a pessoa reconhecer a peça */
  function showLater(key: string) {
    later = later.then(async () => {
      const file = files.get(key);
      const thumb = file && !thumbs.has(key) ? await thumbOf(file).catch(() => undefined) : undefined;
      if (thumb && files.has(key)) photo(key, { thumb });
    });
  }

  /** O próximo lote. Leva também as vizinhas já lidas: a de costas pode ter caído em outro lote que a da frente, ou a frente só subiu depois */
  function nextBatch(): string[] {
    const start = order.findIndex((k) => !asked.has(k) && (queue.has(k) || isNew(k)));
    if (start < 0) return [];
    // para na primeira que ainda está subindo: pular mudaria a ordem
    const wait = order.findIndex((k) => queue.has(k));
    const able = order.slice(0, wait < 0 ? undefined : wait).filter((k) => isNew(k) || (asked.has(k) && thumbs.has(k)));
    const batch = able.filter((_, i) => able.slice(Math.max(0, i - 1), i + 2).some(isNew)).slice(0, NAME_BATCH);
    return batch.some(isNew) && (batch.length === NAME_BATCH || wait < 0) ? batch : [];
  }

  /** Um lote por vez, sem segurar nada: a lista já tem o nome da seção */
  async function ask() {
    const keys = off || asking || gone ? [] : nextBatch();
    if (!keys.length) return tell();
    for (const k of keys) asked.add(k);
    const ctrl = (asking = new AbortController());
    const timer = setTimeout(() => ctrl.abort(), NAMES_WAIT);
    tell();
    try {
      const body = JSON.stringify({ photos: keys.map((k) => thumbs.get(k)), sections: sections.slice(0, MAX_NAME_SECTIONS) });
      const res = await fetch("/api/nomear-pecas", { method: "POST", headers: { "content-type": "application/json" }, body, signal: ctrl.signal });
      const json = (await res.json().catch(() => null)) as Partial<NamesAnswer> | null;
      if (!res.ok || json?.off) off = true;
      const items = Array.isArray(json?.items) ? json.items : [];
      const at = (i: number | null) => (i === null ? null : (keys[i] ?? null));
      const found = keys.flatMap((key, i): Reading[] => (items[i] ? [{ ...items[i], key, same: at(items[i].same), otherColor: at(items[i].otherColor) }] : []));
      if (found.length) read(found);
    } catch {
      // sem internet ou demorou: fica o nome da seção
    } finally {
      clearTimeout(timer);
      asking = null;
    }
    void ask();
  }

  const queue = uploadQueue<File, string>({
    size: AT_ONCE,
    run: async (file, key) => {
      const thumb = await thumbOf(file);
      if (thumb && files.has(key)) {
        // grande demais derrubaria o lote inteiro: esta fica sem leitura
        if (thumb.length <= MAX_NAME_IMAGE) thumbs.set(key, thumb);
        photo(key, { thumb });
      }
      return send(file);
    },
    onDone: (key, url) => {
      files.delete(key);
      uploaded(key, url);
      photo(key, { busy: false });
      sent.add(key);
      void ask();
    },
    onFail: (key, e) => {
      if (e instanceof UploadFail && e.offline) cut.add(key);
      const blocked = e instanceof UploadFail && e.stop;
      photo(key, { busy: false, error: e instanceof UploadFail ? e.message : "A foto não subiu.", blocked });
      if (blocked) showLater(key);
      void ask();
      return blocked;
    },
  });

  /** `plain` = foto que a pessoa pôs numa peça: sobe, mas não precisa de leitura */
  const add = (key: string, file: File, plain = false) => {
    gone = false;
    if (!plain && !order.includes(key)) order.push(key);
    files.set(key, file);
    cut.delete(key);
    photo(key, { busy: true, error: undefined, blocked: undefined });
    queue.add(key, file);
    if (!plain) tell(true);
  };
  return {
    add,
    /** false = o arquivo não está mais aqui (a lista voltou do rascunho): é preciso escolher a foto */
    retry(key: string): boolean {
      const file = files.get(key);
      if (file) add(key, file, !order.includes(key));
      return file != null;
    },
    /** a internet voltou */
    resume() {
      for (const key of [...cut]) {
        const file = files.get(key);
        if (file) add(key, file, !order.includes(key));
      }
    },
    drop(key: string) {
      queue.drop(key);
      files.delete(key);
      thumbs.delete(key);
      cut.delete(key);
      const at = order.indexOf(key);
      if (at >= 0) order.splice(at, 1);
      // a que segurava a fila pode ter sido esta
      void ask();
    },
    /** a tela fechou: a leitura não serve mais */
    stop() {
      gone = true;
      clearTimeout(quiet);
      asking?.abort();
    },
  };
}

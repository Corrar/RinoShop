import type { PhotoImage, PhotoReading } from "./agent";

/** peças trocáveis da rota (nos testes, falsas) */
export type PhotoDeps = {
  enabled: () => boolean;
  /** conta as leituras (uma por foto: cada foto é uma chamada ao modelo); false = acima do limite */
  limit: (userId: string, photos: number) => Promise<boolean>;
  /** loja do lojista ainda pode usar o Vitraa (não recusada, suspensa nem excluída) */
  active: (userId: string) => Promise<boolean>;
  ask: (images: PhotoImage[], signal?: AbortSignal) => Promise<PhotoReading | null>;
};

export type PhotoRequest = { length: number; read: () => Promise<unknown>; signal?: AbortSignal };

/** até 5 fotos reduzidas a 1568 px pelo navegador */
export const MAX_PHOTOS = 5;
export const MAX_BODY = 4_000_000;
const MAX_DATA = 2_000_000;
const DATA_URL = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;

type Result = { status: number; json: PhotoReading | { error: string } };

const OFF = "A leitura por foto está desligada agora. Use a planilha ou cadastre um por um.";
const LIMIT = "Você usou muitas leituras seguidas. Tente de novo daqui a pouco.";
const FAIL = "Não consegui ler agora. Tente de novo ou use a planilha.";

/** Lê os produtos das fotos. As conferências baratas vêm antes de ler o corpo e de chamar a IA. */
export async function handlePhotoRequest(user: { id: string; role: string } | null, req: PhotoRequest, deps: PhotoDeps): Promise<Result> {
  if (!user) return { status: 401, json: { error: "Sua sessão expirou. Entre de novo." } };
  if (user.role !== "MERCHANT" && user.role !== "ADMIN") return { status: 403, json: { error: "Só lojistas podem cadastrar produtos." } };
  // o navegador sempre manda o tamanho; sem ele, o corpo poderia ser lido sem limite
  if (!Number.isFinite(req.length) || req.length <= 0) return { status: 411, json: { error: "Pedido sem tamanho." } };
  if (req.length > MAX_BODY + 4096) return { status: 413, json: { error: "Fotos grandes demais. Envie menos fotos por vez." } };
  if (!deps.enabled()) return { status: 503, json: { error: OFF } };
  if (user.role === "MERCHANT" && !(await deps.active(user.id)))
    return { status: 403, json: { error: "Sua loja não está ativa no Vitraa. Fale com o suporte." } };

  const body = await req.read().catch(() => null);
  const list = (body as { images?: unknown } | null)?.images;
  const images: PhotoImage[] = [];
  if (Array.isArray(list) && list.length >= 1 && list.length <= MAX_PHOTOS)
    for (const s of list) {
      const m = typeof s === "string" && s.length <= MAX_DATA ? DATA_URL.exec(s) : null;
      if (!m) break;
      images.push({ data: m[2], mediaType: m[1] as PhotoImage["mediaType"] });
    }
  if (!Array.isArray(list) || !images.length || images.length !== list.length) return { status: 400, json: { error: "Fotos inválidas." } };

  if (!(await deps.limit(user.id, images.length))) return { status: 429, json: { error: LIMIT } };
  const reading = await deps.ask(images, req.signal);
  if (!reading) return { status: 502, json: { error: FAIL } };
  return { status: 200, json: reading };
}

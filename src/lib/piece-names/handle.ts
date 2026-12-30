import { readSources, isPdf, type PhotoImage } from "@/lib/product-photo/files";
import { normalize } from "@/lib/utils";
import { MAX_NAME_IMAGE, MAX_NAMES_BODY, NAME_BATCH } from "./limits";
import { MAX_NAME_SECTIONS, type NamesAnswer, type PhotoReading } from "./types";

/** peças trocáveis da rota (nos testes, falsas) */
export type NamesDeps = {
  enabled: () => boolean;
  /** loja de roupa ou calçado que ainda pode usar o Vitraa */
  allowed: (userId: string) => Promise<boolean>;
  /** gasta uma unidade por foto; false = acima do limite */
  limit: (userId: string, photos: number) => Promise<boolean>;
  /** a IA não respondeu: devolve o que gastou */
  back: (userId: string, photos: number) => Promise<void>;
  ask: (photos: PhotoImage[], sections: string[], signal?: AbortSignal) => Promise<(PhotoReading | null)[] | null>;
};
export type NamesRequest = { length: number; read: () => Promise<unknown>; signal?: AbortSignal };
type Result = { status: number; json: NamesAnswer | { error: string } };

const no = (status: number, error: string): Result => ({ status, json: { error } });
const BAD = no(400, "Fotos inválidas.");
const OFF: Result = { status: 200, json: { items: [], off: true } };

function readPhotos(body: unknown): PhotoImage[] | null {
  const list = (body as { photos?: unknown } | null)?.photos;
  if (!Array.isArray(list) || !list.length || list.length > NAME_BATCH) return null;
  const photos: PhotoImage[] = [];
  for (const p of list) {
    if (typeof p !== "string" || p.length > MAX_NAME_IMAGE) return null;
    const r = readSources([p]);
    if (!r.ok || isPdf(r.sources[0])) return null;
    photos.push(r.sources[0]);
  }
  return photos;
}

/** o mesmo teto da seção no cadastro da peça */
const MAX_SECTION = 40;
/** As seções como a tela escreveu (é assim que a resposta volta), sem vazias nem repetidas. Tela antiga não manda */
function readSections(body: unknown): string[] | null {
  const list = (body as { sections?: unknown } | null)?.sections ?? [];
  if (!Array.isArray(list) || list.length > MAX_NAME_SECTIONS) return null;
  const found = new Map<string, string>();
  for (const s of list) {
    if (typeof s !== "string" || s.length > MAX_SECTION) return null;
    const key = normalize(s) || s.trim();
    if (key && !found.has(key)) found.set(key, s);
  }
  return [...found.values()];
}

/** Lê o que dá em cada foto. Não grava nada, e nunca é erro para quem está cadastrando: sem leitura, vale a seção */
export async function handleNames(user: { id: string; role: string } | null, req: NamesRequest, deps: NamesDeps): Promise<Result> {
  if (!user) return no(401, "Sua sessão expirou. Entre de novo.");
  if (user.role !== "MERCHANT" && user.role !== "ADMIN") return no(403, "Só lojistas podem cadastrar peças.");
  if (!(await deps.allowed(user.id))) return no(403, "Só para lojas de roupa e calçado.");
  if (!deps.enabled()) return OFF;
  if (!(req.length > 0 && req.length <= MAX_NAMES_BODY)) return BAD;
  const body = await req.read().catch(() => null);
  const [photos, sections] = [readPhotos(body), readSections(body)];
  if (!photos || !sections) return BAD;
  if (!(await deps.limit(user.id, photos.length))) return OFF;
  const items = await deps.ask(photos, sections, req.signal);
  if (items) return { status: 200, json: { items } };
  // quem desistiu no meio não recebe de volta: seria leitura de graça
  if (!req.signal?.aborted) await deps.back(user.id, photos.length);
  return { status: 200, json: { items: [] } };
}

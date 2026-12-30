import { readSources, isPdf, type PhotoImage } from "@/lib/product-photo/files";
import { MAX_NAME_IMAGE, MAX_NAMES_BODY, NAME_BATCH } from "./limits";

/** peças trocáveis da rota (nos testes, falsas) */
export type NamesDeps = {
  enabled: () => boolean;
  /** loja de roupa ou calçado que ainda pode usar o Vitraa */
  allowed: (userId: string) => Promise<boolean>;
  /** gasta uma unidade por foto; false = acima do limite */
  limit: (userId: string, photos: number) => Promise<boolean>;
  /** a IA não respondeu: devolve o que gastou */
  back: (userId: string, photos: number) => Promise<void>;
  ask: (photos: PhotoImage[], signal?: AbortSignal) => Promise<(string | null)[] | null>;
};
export type NamesRequest = { length: number; read: () => Promise<unknown>; signal?: AbortSignal };
/** `off` = não adianta pedir de novo agora (a tela fica com o nome da seção) */
export type NamesAnswer = { names: (string | null)[]; off?: true };
type Result = { status: number; json: NamesAnswer | { error: string } };

const no = (status: number, error: string): Result => ({ status, json: { error } });
const BAD = no(400, "Fotos inválidas.");
const OFF: Result = { status: 200, json: { names: [], off: true } };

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

/** Sugere o nome de cada foto. Não grava nada, e nunca é erro para quem está cadastrando: sem sugestão, vale a seção */
export async function handleNames(user: { id: string; role: string } | null, req: NamesRequest, deps: NamesDeps): Promise<Result> {
  if (!user) return no(401, "Sua sessão expirou. Entre de novo.");
  if (user.role !== "MERCHANT" && user.role !== "ADMIN") return no(403, "Só lojistas podem cadastrar peças.");
  if (!(await deps.allowed(user.id))) return no(403, "Só para lojas de roupa e calçado.");
  if (!deps.enabled()) return OFF;
  if (!(req.length > 0 && req.length <= MAX_NAMES_BODY)) return BAD;
  const photos = readPhotos(await req.read().catch(() => null));
  if (!photos) return BAD;
  if (!(await deps.limit(user.id, photos.length))) return OFF;
  const names = await deps.ask(photos, req.signal);
  if (names) return { status: 200, json: { names } };
  // quem desistiu no meio não recebe de volta: seria leitura de graça
  if (!req.signal?.aborted) await deps.back(user.id, photos.length);
  return { status: 200, json: { names: [] } };
}

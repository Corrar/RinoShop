import type { PhotoReading } from "./agent";
import { readSources, type PhotoSource } from "./files";
import { MAX_BODY } from "./limits";

export { MAX_BODY, MAX_PHOTOS } from "./limits";

/** peças trocáveis da rota (nos testes, falsas) */
export type PhotoDeps = {
  enabled: () => boolean;
  /** conta as leituras (cada foto, ou cada 2 páginas do PDF, é uma chamada ao modelo); false = acima do limite */
  limit: (userId: string, units: number) => Promise<boolean>;
  /** devolve as leituras que `limit` contou: a IA não respondeu */
  back: (userId: string, units: number) => Promise<void>;
  /** conta o pedido antes de abrir os arquivos, mesmo que depois eles não sirvam; não gasta leitura. false = pedidos demais */
  tries: (userId: string) => Promise<boolean>;
  /** loja do lojista ainda pode usar o Vitraa (não recusada, suspensa nem excluída) */
  active: (userId: string) => Promise<boolean>;
  ask: (sources: PhotoSource[], signal?: AbortSignal) => Promise<PhotoReading | null>;
  /** bilhete que dá direito a uma conferência destes arquivos (ticket.ts) */
  ticket: (userId: string, sources: PhotoSource[]) => string;
};

export type PhotoRequest = { length: number; read: () => Promise<unknown>; signal?: AbortSignal };

type Result = { status: number; json: (PhotoReading & { ticket: string; units: number }) | { error: string } };

const OFF = "A leitura por foto está desligada agora. Use a planilha ou cadastre um por um.";
const TRIES = "Você usou muitas leituras seguidas. Tente de novo daqui a pouco.";
/** a cota pode ser da hora ou do dia, e um envio menor ainda pode caber */
const LIMIT = "Você chegou ao limite de leituras por agora. Envie menos fotos ou tente mais tarde.";
const FAIL = "Não consegui ler agora. Tente de novo com uma parte do cardápio por foto ou use a planilha.";

type Login = { id: string; role: string } | null;
type Refused = { status: number; json: { error: string } };

/** As conferências baratas, antes de ler o corpo e de chamar a IA; iguais na leitura e na conferência */
export async function refuseEarly(user: Login, length: number, max: number, deps: Pick<PhotoDeps, "enabled" | "active" | "tries">): Promise<Refused | null> {
  const no = (status: number, error: string) => ({ status, json: { error } });
  if (!user) return no(401, "Sua sessão expirou. Entre de novo.");
  if (user.role !== "MERCHANT" && user.role !== "ADMIN") return no(403, "Só lojistas podem cadastrar produtos.");
  // o navegador sempre manda o tamanho; sem ele, o corpo poderia ser lido sem limite
  if (!Number.isFinite(length) || length <= 0) return no(411, "Pedido sem tamanho.");
  if (length > max + 4096) return no(413, "Fotos grandes demais. Envie menos fotos por vez.");
  if (!deps.enabled()) return no(503, OFF);
  if (user.role === "MERCHANT" && !(await deps.active(user.id))) return no(403, "Sua loja não está ativa no Vitraa. Fale com o suporte.");
  if (!(await deps.tries(user.id))) return no(429, TRIES);
  return null;
}

/** Lê os produtos e os grupos de adicionais das fotos e do PDF. */
export async function handlePhotoRequest(user: Login, req: PhotoRequest, deps: PhotoDeps): Promise<Result> {
  const refused = await refuseEarly(user, req.length, MAX_BODY, deps);
  if (refused || !user) return refused!;
  const body = await req.read().catch(() => null);
  const files = readSources((body as { images?: unknown } | null)?.images, { text: true });
  if (!files.ok) return { status: files.status, json: { error: files.error } };

  if (!(await deps.limit(user.id, files.units))) return { status: 429, json: { error: LIMIT } };
  const reading = await deps.ask(files.sources, req.signal);
  if (!reading) {
    // quem cancelou no meio não recebe de volta: seria leitura de graça
    if (!req.signal?.aborted) await deps.back(user.id, files.units);
    return { status: 502, json: { error: FAIL } };
  }
  return { status: 200, json: { ...reading, ticket: deps.ticket(user.id, files.sources), units: files.units } };
}

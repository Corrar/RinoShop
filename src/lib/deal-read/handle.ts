import { readSources, type PhotoSource } from "@/lib/product-photo/files";
import type { StoreKind } from "@/lib/verticals";
import type { DealAsk } from "./agent";
import { fillDeal, type DealReading } from "./fill";
import { MAX_BODY, MAX_PHRASE } from "./limits";
import { readMenu, type MenuItem } from "./menu";

/** peças trocáveis da rota (nos testes, falsas) */
export type DealReadDeps = {
  enabled: () => boolean;
  /** loja do lojista ainda pode usar o Vitraa (não recusada, suspensa nem excluída) */
  active: (userId: string) => Promise<boolean>;
  /** conta o pedido, mesmo que depois ele não sirva; não gasta leitura. false = pedidos demais */
  tries: (userId: string) => Promise<boolean>;
  /** o cardápio da loja da sessão, o dia de hoje no relógio dela e o tipo de loja (muda "na retirada" para "no local"); null = sem loja */
  shop: (userId: string) => Promise<{ items: MenuItem[]; today: string; kind?: StoreKind } | null>;
  /** gasta uma leitura; false = acima do limite */
  limit: (userId: string) => Promise<boolean>;
  /** devolve a leitura: a IA não respondeu */
  back: (userId: string) => Promise<void>;
  ask: (input: DealAsk, signal?: AbortSignal) => Promise<unknown>;
};

export type DealReadRequest = { length: number; read: () => Promise<unknown>; signal?: AbortSignal };
type Result = { status: number; json: DealReading | { error: string } };

const FAIL = "Não consegui ler agora. Tente de novo ou preencha à mão.";
const no = (status: number, error: string): Result => ({ status, json: { error } });

/** Lê a promoção na arte ou na frase e devolve os campos do formulário. Não grava nada. */
export async function handleDealRead(user: { id: string; role: string } | null, req: DealReadRequest, deps: DealReadDeps): Promise<Result> {
  // as conferências baratas vêm antes de ler o corpo e de chamar a IA
  if (!user) return no(401, "Sua sessão expirou. Entre de novo.");
  if (user.role !== "MERCHANT" && user.role !== "ADMIN") return no(403, "Só lojistas podem criar promoções.");
  // o navegador sempre manda o tamanho; sem ele, o corpo poderia ser lido sem limite
  if (!Number.isFinite(req.length) || req.length <= 0) return no(411, "Pedido sem tamanho.");
  if (req.length > MAX_BODY + 4096) return no(413, "Essa arte é grande demais. Envie uma imagem menor.");
  if (!deps.enabled()) return no(503, "A leitura está desligada agora. Preencha à mão.");
  if (user.role === "MERCHANT" && !(await deps.active(user.id))) return no(403, "Sua loja não está ativa no Vitraa. Fale com o suporte.");
  if (!(await deps.tries(user.id))) return no(429, "Você usou muitas leituras seguidas. Tente daqui a pouco ou preencha à mão.");

  const body = (await req.read().catch(() => null)) as { image?: unknown; text?: unknown } | null;
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (text.length > MAX_PHRASE) return no(400, `Escreva em até ${MAX_PHRASE} letras.`);
  let image: PhotoSource | null = null;
  if (body?.image != null && body.image !== "") {
    const file = readSources([body.image]);
    if (!file.ok) return no(file.status, file.error);
    // PDF comprido gastaria mais de uma leitura: arte de promoção é uma página
    if (file.units > 1) return no(400, "Esse PDF tem páginas demais. Envie só a arte da promoção.");
    image = file.sources[0];
  }
  if (!image && !/[\p{L}\d]/u.test(text)) return no(400, "Envie a arte ou escreva a promoção.");

  const shop = await deps.shop(user.id);
  if (!shop) return no(403, "Cadastre sua loja antes de criar promoções.");
  if (!(await deps.limit(user.id))) return no(429, "Você chegou ao limite de leituras por agora. Tente mais tarde ou preencha à mão.");
  const menu = readMenu(shop.items);
  const reading = fillDeal(await deps.ask({ image, text, menu, today: shop.today }, req.signal), menu, shop.today, shop.kind);
  if (!reading) {
    // quem cancelou no meio não recebe de volta: seria leitura de graça
    if (!req.signal?.aborted) await deps.back(user.id);
    return no(502, FAIL);
  }
  return { status: 200, json: reading };
}

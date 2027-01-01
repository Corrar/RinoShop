import { refuseEarly, type PhotoDeps, type PhotoRequest } from "@/lib/product-photo/handle";
import type { LinkFail, LinkPage } from "./types";

/** peças trocáveis da rota (nos testes, falsas). `tries` conta os links abertos por hora */
export type LinkDeps = Pick<PhotoDeps, "enabled" | "active" | "tries"> & { open: (url: string, signal: AbortSignal) => Promise<LinkPage | LinkFail> };

/** o pedido é só um endereço */
const MAX_BODY = 4_000;
/** tudo: a página, as outras do site e os arquivos */
const TIMEOUT_MS = 50_000;

/** o que aqui se diz de outro jeito que na leitura por foto */
const SAYS: Partial<Record<number, LinkFail>> = {
  413: { code: "BAD", error: "Esse endereço é comprido demais." },
  429: { code: "LIMIT", error: "Você abriu muitos links seguidos. Tente de novo daqui a pouco." },
};

/** Abre o link e devolve o que dá para ler. Não chama a IA nem gasta leitura da cota */
export async function handleLinkRequest(user: { id: string; role: string } | null, req: PhotoRequest, deps: LinkDeps): Promise<{ status: number; json: LinkPage | LinkFail }> {
  const refused = await refuseEarly(user, req.length, MAX_BODY, deps);
  if (refused) return { status: refused.status, json: SAYS[refused.status] ?? { code: "DOWN", error: refused.json.error } };
  const body = (await req.read().catch(() => null)) as { url?: unknown } | null;
  if (typeof body?.url !== "string" || !body.url.trim()) return { status: 400, json: { error: "Cole o endereço do seu cardápio ou site.", code: "BAD" } };
  const limit = AbortSignal.timeout(TIMEOUT_MS);
  const json = await deps.open(body.url.trim(), req.signal ? AbortSignal.any([req.signal, limit]) : limit);
  return { status: "code" in json ? 422 : 200, json };
}

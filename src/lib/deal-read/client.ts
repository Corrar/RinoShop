import type { DealReading } from "./fill";
import { MAX_BODY } from "./limits";

export type { DealFill, DealQuestion, DealReading } from "./fill";
export { MAX_PHRASE } from "./limits";

/** Lado do navegador da leitura da promoção: prepara a arte e pede a leitura. */

const FAIL = "Não consegui ler agora. Tente de novo ou preencha à mão.";
/** um pouco mais que o prazo da rota */
const WAIT = 70_000;
/** o preparo do cardápio por foto só é baixado quando a loja usa a leitura */
const photo = () => import("@/lib/product-photo/client");

/** Arte escolhida → texto pronto para enviar, no tamanho que o modelo vê. Dá erro em português se não abrir */
export const prepareArt = async (file: File): Promise<string> => (await photo()).prepareFile(file);

/** Pede a leitura; cancelado vira { error: "" } (a tela não mostra mensagem) */
export async function readDeal(input: { image?: string; text?: string }, signal: AbortSignal): Promise<DealReading | { error: string }> {
  const text = input.text?.trim();
  if (!input.image && !text) return { error: "Envie a arte ou escreva a promoção." };
  const body = JSON.stringify({ ...(input.image ? { image: input.image } : {}), ...(text ? { text } : {}) });
  if (body.length > MAX_BODY) return { error: "Essa arte é grande demais. Envie uma imagem menor." };
  try {
    const { post } = await photo();
    if (signal.aborted) return { error: "" };
    const { ok, json } = await post<{ fill: object; asks: unknown[]; found: unknown[]; nothing: boolean; message: string }>("/api/promocao-ler", body, signal, WAIT);
    if (ok && json?.nothing && typeof json.message === "string") return { nothing: true, message: json.message };
    if (ok && json?.fill && typeof json.fill === "object" && Array.isArray(json.asks) && Array.isArray(json.found)) return { fill: json.fill, asks: json.asks, found: json.found } as DealReading;
    return { error: json?.error || FAIL };
  } catch {
    return { error: signal.aborted ? "" : FAIL };
  }
}

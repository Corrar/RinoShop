import type { QuoteSnapshot } from "@/lib/quote";

/* Situação do orçamento agora, para a tela de acompanhamento e a lista do aparelho */

/** a resposta leva horas, não segundos: consulta mais espaçada que a do pedido */
export const LIVE_EVERY_MS = 20_000;

/** "gone" = apagado (ou o link não vale mais); null = sem rede ou servidor fora, tentar depois */
export async function readQuote(id: string, token: string | null, signal?: AbortSignal): Promise<QuoteSnapshot | "gone" | null> {
  try {
    const r = await fetch(`/api/orcamento/${encodeURIComponent(id)}${token ? `?t=${encodeURIComponent(token)}` : ""}`, { cache: "no-store", signal });
    if (r.ok) return (await r.json()) as QuoteSnapshot;
    // só o 404 da nossa rota: o de uma rede de hotel ou de uma versão antiga não apaga nada
    if (r.status === 404 && ((await r.json()) as { error?: string })?.error === "not_found") return "gone";
  } catch {
    /* sem rede */
  }
  return null;
}

/** Fica com a versão mais nova: uma consulta lenta não desfaz o que a tela já mostra */
export const newest = (now: QuoteSnapshot, next: QuoteSnapshot) => (next.updatedAt > now.updatedAt ? next : now);

type Page = Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">;

/** Consulta de tempos em tempos com a aba visível, e na hora ao voltar para ela. Devolve como parar */
export function startLive(check: () => Promise<void>, page: Page = document): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  // cada ciclo novo aposenta o anterior: voltar à aba com uma consulta no ar não deixa dois rodando
  let gen = 0;
  const wait = () => {
    timer = setTimeout(tick, LIVE_EVERY_MS);
  };
  const tick = async () => {
    const run = ++gen;
    if (page.visibilityState === "visible") await check();
    if (!stopped && run === gen) wait();
  };
  const onVisible = () => {
    if (page.visibilityState !== "visible") return;
    clearTimeout(timer);
    void tick();
  };
  wait();
  page.addEventListener("visibilitychange", onVisible);
  return () => {
    stopped = true;
    clearTimeout(timer);
    page.removeEventListener("visibilitychange", onVisible);
  };
}

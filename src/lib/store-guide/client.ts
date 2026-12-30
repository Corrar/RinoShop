import { GUIDE_LEADS, type GuideReply, type GuideTalk } from "./types";

/** Lado do navegador do Assistente do lojista: pede a sugestão e confere se a resposta tem o formato do plano. */

const FAIL = "Não consegui responder agora. Tente de novo.";
/** um pouco mais que os 45 s da IA na rota */
const WAIT = 60_000;

const isText = (v: unknown): v is string => typeof v === "string";

function readReply(json: unknown): GuideReply | null {
  if (!json || typeof json !== "object") return null;
  const r = json as Record<string, unknown>;
  if (r.nothing === true) return isText(r.message) && r.message ? { nothing: true, message: r.message } : null;
  if ("orders" in r) {
    const o = r.orders as Record<string, unknown> | null;
    const good = o && typeof o === "object" && Array.isArray(o.deeds) && Array.isArray(o.asks) && Array.isArray(o.already) && o.already.every(isText) && typeof o.missed === "boolean" && (o.left === undefined || (Array.isArray(o.left) && o.left.every(isText))) && (r.source === "ai" || r.source === "rules");
    return good ? (json as GuideReply) : null;
  }
  if ("answer" in r) {
    const good = isText(r.answer) && Array.isArray(r.topics) && r.topics.every(isText) && typeof r.support === "boolean" && (r.source === "ai" || r.source === "rules");
    return good ? { answer: r.answer as string, topics: r.topics as string[], support: r.support as boolean, source: r.source as "ai" | "rules" } : null;
  }
  const lists = [r.asks, r.items, r.works, r.steps];
  if (!isText(r.heard) || !isText(r.advice) || !GUIDE_LEADS.some((l) => l === r.lead) || (r.source !== "ai" && r.source !== "rules") || !lists.every(Array.isArray)) return null;
  return json as GuideReply;
}

/**
 * Pede a sugestão; cancelado vira { error: "" } (a tela não mostra mensagem). Não usa o `post` do cadastro por foto:
 * ele viria junto com todo o preparo de fotos.
 */
export async function requestGuide(talk: GuideTalk, signal: AbortSignal): Promise<GuideReply | { error: string }> {
  if (signal.aborted) return { error: "" };
  // AbortSignal.any ainda falta em celular de loja: junta à mão o cancelar e o tempo
  const ctrl = new AbortController();
  const stop = () => ctrl.abort();
  signal.addEventListener("abort", stop);
  const timer = setTimeout(stop, WAIT);
  try {
    const res = await fetch("/api/assistente", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(talk), signal: ctrl.signal });
    const json: unknown = await res.json().catch((e) => {
      // cortado no meio da resposta não é "resposta vazia"
      if (ctrl.signal.aborted) throw e;
      return null;
    });
    if (res.ok) return readReply(json) ?? { error: FAIL };
    const said = (json as { error?: unknown } | null)?.error;
    return { error: isText(said) && said ? said : FAIL };
  } catch {
    if (signal.aborted) return { error: "" };
    return { error: ctrl.signal.aborted ? "A resposta demorou demais. Tente de novo." : "Não deu para enviar. Confira a internet e tente de novo." };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
  }
}

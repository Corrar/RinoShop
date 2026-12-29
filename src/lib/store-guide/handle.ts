import { readBefore } from "./before";
import { MAX_ANSWER, MAX_GUIDE_BODY, MAX_QUESTION, MAX_STORY, MAX_TURNS, MIN_STORY } from "./limits";
import type { GuideReply, GuideStore, GuideTalk, GuideTurn } from "./types";

/** peças trocáveis da rota (nos testes, falsas) */
export type GuideDeps = {
  /** a IA está ligada; desligada, valem as regras locais */
  enabled: () => boolean;
  /** loja do lojista ainda pode usar o Vitraa (não recusada, suspensa nem excluída) */
  active: (userId: string) => Promise<boolean>;
  /** conta o pedido, mesmo que depois ele não sirva; não gasta a cota da IA. false = pedidos demais */
  tries: (userId: string) => Promise<boolean>;
  /** o que se sabe da loja da sessão; null = sem loja */
  shop: (userId: string) => Promise<GuideStore | null>;
  /** gasta uma chamada da IA; false = acima do limite */
  limit: (userId: string) => Promise<boolean>;
  /** devolve a chamada: a IA não respondeu */
  back: (userId: string) => Promise<void>;
  ask: (talk: GuideTalk, store: GuideStore, signal?: AbortSignal) => Promise<unknown>;
  /** confere a resposta da IA; null = não serve */
  clean: (talk: GuideTalk, store: GuideStore, raw: unknown) => GuideReply | null;
  /** a sugestão ou a resposta pelas regras, sem IA */
  local: (talk: GuideTalk, store: GuideStore) => GuideReply;
};

export type GuideRequest = { length: number; read: () => Promise<unknown>; signal?: AbortSignal };
type Result = { status: number; json: GuideReply | { error: string } };
const no = (status: number, error: string): Result => ({ status, json: { error } });

/** Sem letra de controle nem metade de emoji cortado (a API recusa o pedido inteiro). As quebras de linha ficam */
const tidy = (s: string) =>
  s
    .replace(/\r\n?/g, "\n")
    .replace(/[^\P{Cc}\n]|\p{Cs}/gu, " ")
    .trim();

/** A conversa que a tela mandou, conferida; texto = o motivo da recusa, dito à pessoa */
export function readTalk(body: unknown): GuideTalk | string {
  const raw = (body ?? {}) as { story?: unknown; turns?: unknown; before?: unknown };
  const story = typeof raw.story === "string" ? tidy(raw.story) : "";
  if (story.length < MIN_STORY || !/\p{L}{2}/u.test(story)) return "Conte um pouco mais sobre o que você vende ou faz.";
  if (story.length > MAX_STORY) return `Conte em até ${MAX_STORY} letras.`;
  const list = raw.turns ?? [];
  if (!Array.isArray(list)) return "Não entendi as respostas. Tente de novo.";
  if (list.length > MAX_TURNS) return "Foram muitas mudanças seguidas. Comece de novo com a história completa.";
  const turns: GuideTurn[] = [];
  for (const t of list as ({ question?: unknown; answer?: unknown } | null)[]) {
    if (typeof t?.question !== "string" || typeof t.answer !== "string") return "Não entendi as respostas. Tente de novo.";
    const turn = { question: tidy(t.question), answer: tidy(t.answer) };
    if (turn.question.length > MAX_QUESTION) return "Não entendi as respostas. Tente de novo.";
    if (turn.answer.length > MAX_ANSWER) return `Escreva cada resposta em até ${MAX_ANSWER} letras.`;
    // pergunta pulada conta: o assistente não insiste nela
    if (turn.question || turn.answer) turns.push(turn);
  }
  const before = readBefore(raw.before);
  return { story, turns, ...(before ? { before } : {}) };
}

/** só o tipo do erro: a mensagem poderia trazer o que a pessoa escreveu */
const warn = (step: string, e: unknown) => console.error(`[store-guide] ${step}`, e instanceof Error ? e.name : typeof e);

/** Ouve o caso da loja e devolve a sugestão. Sem IA (chave, cota, demora, erro), as regras locais respondem. Não grava nada. */
export async function handleGuide(user: { id: string; role: string } | null, req: GuideRequest, deps: GuideDeps): Promise<Result> {
  // as conferências baratas vêm antes de ler o corpo e de chamar a IA
  if (!user) return no(401, "Sua sessão expirou. Entre de novo.");
  if (user.role !== "MERCHANT" && user.role !== "ADMIN") return no(403, "Só lojistas podem usar o assistente.");
  // o navegador sempre manda o tamanho; sem ele, o corpo poderia ser lido sem limite
  if (!Number.isFinite(req.length) || req.length <= 0) return no(411, "Pedido sem tamanho.");
  if (req.length > MAX_GUIDE_BODY) return no(413, "Esse texto é grande demais. Conte com menos palavras.");
  if (user.role === "MERCHANT" && !(await deps.active(user.id))) return no(403, "Sua loja não está ativa no Vitraa. Fale com o suporte.");
  if (!(await deps.tries(user.id))) return no(429, "Você pediu muitas sugestões seguidas. Tente daqui a pouco.");

  const talk = readTalk(await req.read().catch(() => null));
  if (typeof talk === "string") return no(400, talk);
  const store = await deps.shop(user.id);
  if (!store) return no(403, "Cadastre sua loja antes de usar o assistente.");

  if (deps.enabled() && (await deps.limit(user.id))) {
    let reply: GuideReply | null = null;
    try {
      const raw = await deps.ask(talk, store, req.signal);
      reply = raw == null ? null : deps.clean(talk, store, raw);
    } catch (e) {
      warn("resposta da IA não serviu", e);
    }
    if (reply) return { status: 200, json: reply };
    // quem cancelou no meio não recebe de volta: seria chamada de graça
    if (!req.signal?.aborted) await deps.back(user.id).catch((e) => warn("cota não voltou", e));
  }
  return { status: 200, json: deps.local(talk, store) };
}

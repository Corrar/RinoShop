import type { PieceRow } from "@/components/painel/pieces/list";
import { readSay, worthAsking } from "./say";
import { forAi } from "./say-private";
import type { Said } from "./types";

/** o tamanho do pedido, igual na tela e no servidor */
export const MAX_SAY = 300;
const MAX_BODY = 4_000;
/** peças que vão para a IA, da mais nova para a mais antiga */
export const SAY_PIECES = 400;

/** `said` = leu (e pode não ter entendido); `off` = desligada ou sem cota hoje; `retry` = deu erro ou demorou, e de novo pode dar */
export type SayAnswer = { said: Said } | { off: true } | { retry: true };
type Result = { status: number; json: SayAnswer | { error: string } };
/** peças trocáveis da rota (nos testes, falsas) */
export type SayDeps = {
  enabled: () => boolean;
  /** as peças da loja de roupa desta pessoa; null = não tem loja que possa usar */
  rows: (userId: string) => Promise<PieceRow[] | null>;
  limit: (userId: string) => Promise<boolean>;
  /** a IA não respondeu: devolve o que gastou */
  back: (userId: string) => Promise<void>;
  ask: (text: string, rows: PieceRow[], signal?: AbortSignal) => Promise<Said | null>;
};
export type SayRequest = { length: number; read: () => Promise<unknown>; signal?: AbortSignal };

const no = (status: number, error: string): Result => ({ status, json: { error } });
const answer = (json: SayAnswer): Result => ({ status: 200, json });
const BAD = no(400, "Frase inválida.");

/** Entende a frase que o aparelho não fechou. Não grava nada: quem confirma é a pessoa, na tela */
export async function handleSay(user: { id: string; role: string } | null, req: SayRequest, deps: SayDeps): Promise<Result> {
  if (!user) return no(401, "Sua sessão expirou. Entre de novo.");
  if (user.role !== "MERCHANT" && user.role !== "ADMIN") return no(403, "Só para quem tem loja.");
  if (!(req.length > 0 && req.length <= MAX_BODY)) return BAD;
  const text = ((await req.read().catch(() => null)) as { text?: unknown } | null)?.text;
  if (typeof text !== "string" || !text.trim() || text.length > MAX_SAY) return BAD;
  const rows = await deps.rows(user.id);
  if (!rows) return no(403, "Só para lojas de roupa e calçado.");
  // a lista daqui é a de agora: uma peça que acabou de entrar pode fechar a frase sem a IA
  // o nome, o telefone e o endereço de quem comprou não saem daqui
  const phrase = worthAsking(text, rows) ? forAi(text, rows) : null;
  if (phrase === null) return answer({ said: readSay(text, rows) });
  if (!deps.enabled() || !(await deps.limit(user.id))) return answer({ off: true });
  const said = await deps.ask(phrase, rows, req.signal);
  if (said) return answer({ said });
  // quem desistiu no meio não recebe de volta: seria leitura de graça
  if (!req.signal?.aborted) await deps.back(user.id);
  return answer({ retry: true });
}

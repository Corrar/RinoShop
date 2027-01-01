import type { PhotoCheck } from "./check";
import { readSources, sourceMark, type PhotoSource } from "./files";
import { draftText } from "./fixes";
import { refuseEarly, type PhotoDeps, type PhotoRequest } from "./handle";
import { MAX_CHECK_BODY, MAX_DRAFT_TEXT } from "./limits";
import { cleanDraft, type PhotoList } from "./rows";
import { payingTickets } from "./ticket";

/** peças trocáveis da rota (nos testes, falsas) */
export type CheckDeps = Pick<PhotoDeps, "enabled" | "active" | "tries"> & {
  /** gasta o bilhete; false = já foi usado */
  once: (ticket: string) => Promise<boolean>;
  ask: (sources: PhotoSource[], draft: PhotoList, kept: string[], signal?: AbortSignal) => Promise<PhotoCheck | null>;
};

type Result = { status: number; json: PhotoCheck | { error: string } };

/**
 * Confere a leitura com todas as fotos juntas. Não gasta outra leitura da cota: quem paga é o bilhete que veio dela, uma
 * vez. Qualquer erro aqui é só para a tela seguir com o que já leu.
 */
export async function handleCheckRequest(user: { id: string; role: string } | null, req: PhotoRequest, deps: CheckDeps, noSection?: string): Promise<Result> {
  const no = (status: number, error: string) => ({ status, json: { error } });
  const refused = await refuseEarly(user, req.length, MAX_CHECK_BODY, deps);
  if (refused || !user) return refused!;
  const body = (await req.read().catch(() => null)) as { images?: unknown; tickets?: unknown; draft?: unknown; kept?: unknown } | null;
  const files = readSources(body?.images, { text: true });
  if (!files.ok) return no(files.status, files.error);
  const draft = cleanDraft(body?.draft, noSection);
  if (!draft) return no(400, "Lista inválida. Leia as fotos de novo.");
  // o que a IA vai receber cabe num cardápio de verdade: sem arquivo repetido nem texto sem fim
  if (draftText(draft).length > MAX_DRAFT_TEXT) return no(400, "Essa lista é grande demais para conferir de uma vez.");
  const sources = [...new Map(files.sources.map((s) => [sourceMark(s), s])).values()];
  const tickets = payingTickets(body?.tickets, user.id, sources);
  if (!tickets) return no(403, "Leia as fotos antes de conferir.");
  let paid = false;
  for (const t of tickets) if ((paid = await deps.once(t))) break;
  if (!paid) return no(429, "Essas fotos já foram conferidas.");

  const keys = new Set([...draft.items, ...draft.groups].map((x) => x.key));
  const kept = Array.isArray(body?.kept) ? [...new Set(body.kept.filter((k): k is string => typeof k === "string" && keys.has(k)))] : [];
  const checked = await deps.ask(sources, draft, kept, req.signal);
  return checked ? { status: 200, json: checked } : no(502, "Não consegui conferir agora.");
}

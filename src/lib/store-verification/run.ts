import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { AnthropicError } from "@anthropic-ai/sdk";
import { db } from "@/lib/db";
import { revalidatePath } from "@/lib/public-cache";
import { notifyAdmins, sendPushToUser } from "@/lib/push";
import { gatherFacts, type Check } from "./checks";
import { runVerificationAgent, VerificationAgentError, type AgentVerdict } from "./agent";
import { loadStoreImages } from "./images";

/**
 * Verificação automática da loja recém-cadastrada:
 * 1. fatos sem IA (documento, Receita completa, repetidos, conta do dono) → 2. parecer do
 *    agente, que também olha as fotos e pode pesquisar e abrir o site/Instagram →
 * 3. o código decide: aprova sozinho só com parecer APPROVE confiante, risco baixo, nada
 *    proibido e nenhum bloqueio; o resto fica "em análise" e o admin recebe o resumo.
 * Falhou (API fora, tempo esgotado)? Tenta de novo sozinho, com espera crescente, quando o
 * lojista ou o admin abrem o painel e uma vez por dia (cron), até MAX_ATTEMPTS por dia.
 * Sem ANTHROPIC_API_KEY o agente não roda e toda loja nova espera o admin.
 */

export const verificationEnabled = () => Boolean(process.env.ANTHROPIC_API_KEY?.trim());

/** confiança mínima do parecer para aprovar sem pessoa */
export const AUTO_APPROVE_CONFIDENCE = 0.8;
/** uma verificação "rodando" há mais tempo que isso morreu no caminho (função encerrada) */
const STALE_MS = 10 * 60_000;
/** falhas seguidas em 24 h antes de desistir e deixar só para o admin */
export const MAX_ATTEMPTS = 3;
/** espera antes da próxima tentativa: 5 min, 10 min, 15 min... */
const RETRY_STEP_MS = 5 * 60_000;

export type Outcome = "AUTO_APPROVED" | "REVIEW";
export type Trigger = "signup" | "retry" | "edit" | "admin";

export function decide(
  v: Pick<AgentVerdict, "verdict" | "confidence"> & Partial<Pick<AgentVerdict, "risk" | "prohibited">>,
  hardFlags: string[],
): Outcome {
  return v.verdict === "APPROVE" &&
    v.confidence >= AUTO_APPROVE_CONFIDENCE &&
    (v.risk ?? "baixo") === "baixo" &&
    !v.prohibited &&
    hardFlags.length === 0
    ? "AUTO_APPROVED"
    : "REVIEW";
}

const VERDICT_TEXT: Record<AgentVerdict["verdict"], string> = {
  APPROVE: "parece legítima",
  REVIEW: "precisa de um olhar",
  REJECT: "parece suspeita",
};

/** Falhas desde o último parecer concluído (nas últimas 24 h) */
async function recentErrors(storeId: string) {
  const since = new Date(Date.now() - 24 * 3600_000);
  const lastDone = await db.storeVerification.findFirst({
    where: { storeId, status: "DONE" },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  const from = lastDone && lastDone.createdAt > since ? lastDone.createdAt : since;
  return db.storeVerification.count({ where: { storeId, status: "ERROR", createdAt: { gt: from } } });
}

/**
 * A loja precisa (de novo) da verificação? Nunca rodou, morreu no meio (função encerrada)
 * ou falhou e já passou a espera da próxima tentativa. Usado pelo painel, pelo admin e pelo cron.
 */
export async function needsVerification(storeId: string) {
  if (!verificationEnabled()) return false;
  const last = await db.storeVerification.findFirst({ where: { storeId }, orderBy: { createdAt: "desc" } });
  if (!last) return true;
  const age = Date.now() - last.createdAt.getTime();
  if (last.status === "RUNNING") return age > STALE_MS;
  if (last.status === "ERROR") {
    const errors = await recentErrors(storeId);
    return errors < MAX_ATTEMPTS && age > RETRY_STEP_MS * errors;
  }
  return false;
}

/** Retoma as verificações perdidas ou que falharam (lojas em análise dos últimos 14 dias) */
export async function resumePendingVerifications(opts: { limit?: number; client?: Anthropic; only?: string[] } = {}) {
  if (!verificationEnabled()) return { checked: 0, ran: 0 };
  const stores = await db.store.findMany({
    where: {
      status: "PENDING",
      deletedAt: null,
      createdAt: { gt: new Date(Date.now() - 14 * 86_400_000) },
      ...(opts.only ? { id: { in: opts.only } } : {}),
    },
    orderBy: { createdAt: "asc" },
    select: { id: true },
    take: 30,
  });
  let ran = 0;
  for (const s of stores) {
    if (ran >= (opts.limit ?? 2)) break;
    if (!(await needsVerification(s.id))) continue;
    // um de cada vez: cada um leva até ~3 min e a função tem 5
    await verifyStore(s.id, { trigger: "retry", client: opts.client });
    ran++;
  }
  return { checked: stores.length, ran };
}

export async function verifyStore(storeId: string, opts: { force?: boolean; client?: Anthropic; trigger?: Trigger } = {}) {
  const store = await db.store.findUnique({
    where: { id: storeId },
    select: { id: true, name: true, status: true, ownerId: true, deletedAt: true, city: true },
  });
  if (!store || store.deletedAt || store.status === "DELETED") return null;

  // outra verificação desta loja em andamento: não roda duas vezes
  const running = await db.storeVerification.findFirst({
    where: { storeId, status: "RUNNING", createdAt: { gt: new Date(Date.now() - STALE_MS) } },
    select: { id: true },
  });
  if (running && !opts.force) return null;

  const trigger = opts.trigger ?? (opts.force ? "admin" : "signup");
  // já teve parecer antes (lojista editou ou admin pediu de novo): não repete o aviso de "revisar"
  const [hadResult, hadError] = await Promise.all([
    db.storeVerification.count({ where: { storeId, status: "DONE" } }),
    db.storeVerification.count({ where: { storeId, status: "ERROR" } }),
  ]);
  const row = await db.storeVerification.create({ data: { storeId, trigger }, select: { id: true } });
  const link = `/admin/lojas/${storeId}`;
  const pending = store.status === "PENDING";

  let baseChecks: Check[] = [];
  try {
    const facts = await gatherFacts(storeId);
    if (!facts) throw new Error("Loja não encontrada.");
    baseChecks = facts.checks;

    if (!verificationEnabled()) {
      await db.storeVerification.update({
        where: { id: row.id },
        data: {
          status: "DONE",
          outcome: "REVIEW",
          summary: "Verificação automática desligada (sem chave da Anthropic). Confira os dados e aprove.",
          checks: baseChecks,
          finishedAt: new Date(),
        },
      });
      if (pending && !hadResult)
        await notifyAdmins({
          title: `Loja nova esperando aprovação · ${store.name}`,
          body: `${store.city}. Toque para conferir e aprovar.`,
          url: link,
          tag: `vitraa-loja-${storeId}`,
        });
      return { outcome: "REVIEW" as Outcome };
    }

    const images = await loadStoreImages([
      { label: "logo da loja", url: facts.store.logoUrl },
      { label: "capa da loja", url: facts.store.coverUrl },
      ...facts.products.sample.filter((p) => p.imageUrl).map((p) => ({ label: `foto do produto “${p.name}”`, url: p.imageUrl })),
    ]);
    const result = await runVerificationAgent(facts, opts.client, { images });
    const outcome = decide(result.verdict, facts.hardFlags);
    await db.storeVerification.update({
      where: { id: row.id },
      data: {
        status: "DONE",
        verdict: result.verdict.verdict,
        confidence: result.verdict.confidence,
        risk: result.verdict.risk,
        prohibited: result.verdict.prohibited,
        summary: result.verdict.summary,
        checks: [...baseChecks, ...result.verdict.points],
        sources: result.sources,
        outcome,
        model: result.model,
        finishedAt: new Date(),
      },
    });

    let approved = false;
    if (outcome === "AUTO_APPROVED" && pending) {
      // CNPJ ativo e com o nome batendo: ganha também o selo de verificada
      const badge = facts.cnpj?.situacao === "ATIVA" && result.verdict.cnpj_name_matches === "sim";
      const done = await db.store.updateMany({
        where: { id: storeId, status: "PENDING" },
        data: { status: "ACTIVE", ...(badge ? { verified: true } : {}) },
      });
      approved = done.count > 0;
      if (approved) {
        // rodando depois da página (after) o Next pode recusar a revalidação: o cache curto expira sozinho
        try {
          revalidatePath("/", "layout");
        } catch {}
        await sendPushToUser(store.ownerId, {
          title: "Sua loja foi aprovada!",
          body: `${store.name} já aparece no Vitraa. Capriche nas fotos e nos produtos.`,
          url: "/painel",
          tag: "vitraa-loja-aprovada",
        });
      }
    }

    const reason = facts.hardFlags[0] ?? (result.verdict.prohibited ? "Pode vender algo proibido." : result.verdict.summary);
    if (pending && (approved || !hadResult))
      await notifyAdmins(
        approved
          ? {
              title: `Loja nova aprovada · ${store.name}`,
              body: `${store.city}. O agente aprovou: ${result.verdict.summary}`.slice(0, 180),
              url: link,
              tag: `vitraa-loja-${storeId}`,
              quiet: true,
            }
          : {
              title: `Loja nova para revisar · ${store.name}`,
              body: `Agente: ${VERDICT_TEXT[result.verdict.verdict]}${result.verdict.risk === "alto" ? " (risco alto)" : ""}. ${reason}`.slice(0, 180),
              url: link,
              tag: `vitraa-loja-${storeId}`,
            },
      );
    return { outcome, approved };
  } catch (e) {
    console.error("verificação da loja", e);
    await db.storeVerification.update({
      where: { id: row.id },
      data: {
        status: "ERROR",
        outcome: "REVIEW",
        checks: baseChecks,
        error: errorText(e),
        finishedAt: new Date(),
      },
    });
    // só o primeiro erro avisa: as novas tentativas são automáticas
    if (pending && !hadResult && !hadError)
      await notifyAdmins({
        title: `Loja nova para revisar · ${store.name}`,
        body: "A verificação automática falhou agora e vai tentar de novo sozinha. Se quiser, confira e aprove.",
        url: link,
        tag: `vitraa-loja-${storeId}`,
      });
    return { outcome: "REVIEW" as Outcome, error: true };
  }
}

/** Mensagem curta e sem dados sensíveis para o admin */
function errorText(e: unknown) {
  if (e instanceof VerificationAgentError) return e.message;
  if (e instanceof AnthropicError) {
    const status = (e as { status?: number }).status;
    if (status === 401 || status === 403) return "Chave da Anthropic recusada (confira ANTHROPIC_API_KEY).";
    if (status === 429) return "Limite de uso da API da Anthropic atingido agora.";
    if (status && status >= 500) return "API da Anthropic fora do ar agora.";
    if (status === 400) return "Pedido recusado pela API da Anthropic.";
    return "Sem conexão com a API da Anthropic.";
  }
  return e instanceof Error ? e.message.slice(0, 300) : "Erro desconhecido";
}

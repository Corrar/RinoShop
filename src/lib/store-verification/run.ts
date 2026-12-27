import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { AnthropicError } from "@anthropic-ai/sdk";
import { db } from "@/lib/db";
import { revalidatePath } from "@/lib/public-cache";
import { notifyAdmins, sendPushToUser } from "@/lib/push";
import { gatherFacts, type Check } from "./checks";
import { confirmRejection, CONFIRM_BUDGET_MS, runVerificationAgent, VERIFY_MODEL, VerificationAgentError, type AgentVerdict } from "./agent";
import { buttonEmail, sendEmail } from "@/lib/email";
import { siteUrl } from "@/lib/site";
import { missingItems } from "@/lib/store-readiness";
import { lockStore } from "@/lib/product-import-save";
import { loadStoreImages } from "./images";
import { keyFieldsChanged, liveRecheckNeeded } from "./when";

/**
 * Verificação automática da loja recém-cadastrada:
 * 1. fatos sem IA (documento, Receita completa, repetidos, conta do dono) → 2. parecer do
 *    agente, que também olha as fotos e pode pesquisar e abrir o site/Instagram →
 * 3. o código decide: aprova sozinho só com parecer APPROVE confiante, risco baixo, nada
 *    proibido e nenhum bloqueio; recusa sozinho só com REJECT muito confiante, de risco alto
 *    ou atividade proibida, e se uma segunda opinião (raciocínio ainda maior) confirmar;
 *    o resto fica "em análise" e o admin recebe o resumo. O admin pode reverter tudo.
 * Falhou (API fora, tempo esgotado)? Tenta de novo sozinho, com espera crescente, quando o
 * lojista ou o admin abrem o painel e uma vez por dia (cron), até MAX_ATTEMPTS por dia.
 * Dados com marca de loja que saiu suspensa ou recusada (lib/erased-marks.ts): quem aprova ou recusa é sempre uma pessoa.
 * Se a loja muda enquanto o agente confere, o parecer é de outra loja: nada é decidido e a
 * conferência conta como falha, para ser refeita com os dados novos.
 * Sem ANTHROPIC_API_KEY o agente não roda e toda loja nova espera o admin.
 */

export const verificationEnabled = () => Boolean(process.env.ANTHROPIC_API_KEY?.trim());

/** confiança mínima do parecer para aprovar sem pessoa */
export const AUTO_APPROVE_CONFIDENCE = 0.8;
/** confiança mínima do REJECT para recusar sem pessoa (ainda passa pela segunda opinião) */
export const AUTO_REJECT_CONFIDENCE = 0.85;
/** tempo total da verificação, dentro dos 300 s da função */
const TOTAL_BUDGET_MS = 270_000;
/** uma verificação "rodando" há mais tempo que isso morreu no caminho (função encerrada) */
const STALE_MS = 10 * 60_000;
/** falhas seguidas em 24 h antes de desistir e deixar só para o admin */
export const MAX_ATTEMPTS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
/** espera antes da próxima tentativa: 5 min, 10 min, 15 min... */
const RETRY_STEP_MS = 5 * 60_000;

/** motivo (visto pelo admin) da conferência descartada porque a loja mudou no meio */
const CHANGED_ERROR = "A loja mudou durante a verificação: este parecer é dos dados antigos. Vai ser refeita sozinha.";

export type Outcome = "AUTO_APPROVED" | "AUTO_REJECTED" | "REVIEW";
export type Trigger = "signup" | "retry" | "edit" | "admin";

export function decide(
  v: Pick<AgentVerdict, "verdict" | "confidence"> & Partial<Pick<AgentVerdict, "risk" | "prohibited">>,
  hardFlags: string[],
): Outcome {
  if (
    v.verdict === "APPROVE" &&
    v.confidence >= AUTO_APPROVE_CONFIDENCE &&
    (v.risk ?? "baixo") === "baixo" &&
    !v.prohibited &&
    hardFlags.length === 0
  )
    return "AUTO_APPROVED";
  // recusar sem pessoa: só fraude ou proibido muito claro (e ainda falta a segunda opinião)
  if (v.verdict === "REJECT" && v.confidence >= AUTO_REJECT_CONFIDENCE && (v.risk === "alto" || v.prohibited)) return "AUTO_REJECTED";
  return "REVIEW";
}

const VERDICT_TEXT: Record<AgentVerdict["verdict"], string> = {
  APPROVE: "parece legítima",
  REVIEW: "precisa de um olhar",
  REJECT: "parece suspeita",
};

/**
 * Falhas desde o último parecer concluído (nas últimas 24 h). Uma verificação que ficou
 * "rodando" além do tempo morreu no caminho (função encerrada) e também conta.
 */
async function recentErrors(storeId: string) {
  const since = new Date(Date.now() - 24 * 3600_000);
  const lastDone = await db.storeVerification.findFirst({
    where: { storeId, status: "DONE" },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  const from = lastDone && lastDone.createdAt > since ? lastDone.createdAt : since;
  return db.storeVerification.count({
    where: {
      storeId,
      createdAt: { gt: from },
      OR: [{ status: "ERROR" }, { status: "RUNNING", createdAt: { lt: new Date(Date.now() - STALE_MS) } }],
    },
  });
}

/** Conferência desta loja em andamento (a que passou do tempo morreu no caminho e não conta) */
export async function verificationRunning(storeId: string) {
  return (await db.storeVerification.count({ where: { storeId, status: "RUNNING", createdAt: { gt: new Date(Date.now() - STALE_MS) } } })) > 0;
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
  if (last.status === "RUNNING" && age <= STALE_MS) return false;
  if (last.status === "RUNNING" || last.status === "ERROR") {
    const errors = await recentErrors(storeId);
    return errors < MAX_ATTEMPTS && age > RETRY_STEP_MS * errors;
  }
  return false;
}

/**
 * Retoma as verificações perdidas ou que falharam: lojas em análise dos últimos 14 dias e, depois
 * delas, lojas no ar cuja conferência por edição não terminou nas últimas 48 h.
 * `budgetMs`: tempo que a função ainda tem. A primeira sempre roda; a próxima só começa se
 * ainda couber uma verificação inteira, para a função não ser encerrada no meio de uma.
 */
export async function resumePendingVerifications(opts: { limit?: number; client?: Anthropic; only?: string[]; budgetMs?: number } = {}) {
  if (!verificationEnabled()) return { checked: 0, ran: 0 };
  const startedAt = Date.now();
  const only = opts.only ? { id: { in: opts.only } } : {};
  const [waiting, live] = await Promise.all([
    db.store.findMany({
      where: { status: "PENDING", deletedAt: null, createdAt: { gt: new Date(Date.now() - 14 * DAY_MS) }, ...only },
      orderBy: { createdAt: "asc" },
      select: { id: true },
      take: 30,
    }),
    db.store.findMany({
      where: {
        status: "ACTIVE",
        deletedAt: null,
        verifications: { some: { status: { in: ["ERROR", "RUNNING"] }, createdAt: { gt: new Date(Date.now() - 2 * DAY_MS) } } },
        ...only,
      },
      select: { id: true },
      take: 30,
    }),
  ]);
  const stores = [...waiting, ...live];
  let ran = 0;
  for (const s of stores) {
    if (ran >= (opts.limit ?? 2)) break;
    if (ran > 0 && opts.budgetMs !== undefined && Date.now() - startedAt + TOTAL_BUDGET_MS > opts.budgetMs) break;
    if (!(await needsVerification(s.id))) continue;
    // um de cada vez: cada um leva até TOTAL_BUDGET_MS
    await verifyStore(s.id, { trigger: "retry", client: opts.client });
    ran++;
  }
  return { checked: stores.length, ran };
}

/** pareceres do modelo por dia (VERIFY_DAILY_LIMIT; padrão 40) */
const dailyLimit = () => {
  const n = Number(process.env.VERIFY_DAILY_LIMIT);
  return Number.isFinite(n) && n > 0 ? n : 40;
};

export async function verifyStore(storeId: string, opts: { force?: boolean; client?: Anthropic; trigger?: Trigger } = {}) {
  const startedAt = Date.now();
  const store = await db.store.findUnique({
    where: { id: storeId },
    select: { id: true, name: true, status: true, ownerId: true, deletedAt: true, city: true, owner: { select: { email: true } } },
  });
  if (!store || store.deletedAt || store.status === "DELETED") return null;

  // outra verificação desta loja em andamento: não roda duas vezes
  if (!opts.force && (await verificationRunning(storeId))) return null;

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
  // com bloqueio, o admin vê o motivo antes de aprovar, também quando a conferência não termina
  let flag: string | undefined;
  const nextStep = () => (flag ? `Olhe antes de aprovar: ${flag}` : "Se quiser, confira e aprove.");
  try {
    const facts = await gatherFacts(storeId);
    if (!facts) throw new Error("Loja não encontrada.");
    baseChecks = facts.checks;
    flag = facts.hardFlags[0];

    // teto de gasto: cada parecer custa chamadas ao modelo; cadastros em massa caem na fila do admin.
    // Reserva antes de chamar: a linha ganha o modelo já agora, então conta mesmo se falhar,
    // passar do tempo ou ainda estiver rodando. Marca e depois conta: com vários cadastros
    // juntos, no pior caso um a mais fica para o admin, nunca um a mais gasta.
    let overBudget = false;
    if (verificationEnabled()) {
      await db.storeVerification.update({ where: { id: row.id }, data: { model: VERIFY_MODEL } });
      if (!opts.force) {
        const used = await db.storeVerification.count({ where: { createdAt: { gt: new Date(Date.now() - DAY_MS) }, model: { not: null } } });
        overBudget = used > dailyLimit();
        if (overBudget) await db.storeVerification.update({ where: { id: row.id }, data: { model: null } });
      }
    }
    if (!verificationEnabled() || overBudget) {
      await db.storeVerification.update({
        where: { id: row.id },
        data: {
          status: "DONE",
          outcome: "REVIEW",
          summary: `${overBudget ? "Limite diário de verificações automáticas atingido." : "Verificação automática desligada (sem chave da Anthropic)."} ${flag ? `Olhe antes de aprovar: ${flag}` : "Confira os dados e aprove."}`,
          checks: baseChecks,
          finishedAt: new Date(),
        },
      });
      if (pending && !hadResult)
        await notifyAdmins({
          title: `Loja nova esperando aprovação · ${store.name}`,
          body: `${store.city}. ${flag ? `Olhe antes de aprovar: ${flag}` : "Toque para conferir e aprovar."}`.slice(0, 180),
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
    let outcome = decide(result.verdict, facts.hardFlags);
    if (facts.marked && outcome === "AUTO_REJECTED") outcome = "REVIEW";
    const points: Check[] = [...result.verdict.points];
    if (outcome === "AUTO_REJECTED") {
      // loja já aprovada ou recusada não muda por aqui; só a que está na fila
      const second = pending
        ? await confirmRejection(facts, result, opts.client, {
            images,
            budgetMs: Math.min(CONFIRM_BUDGET_MS, TOTAL_BUDGET_MS - (Date.now() - startedAt)),
          })
        : { confirm: false, reason: "A loja não está mais em análise." };
      points.push({ label: "Segunda opinião", state: second.confirm ? "problema" : "atencao", detail: second.reason });
      if (!second.confirm) outcome = "REVIEW";
    }
    const ownerReason = result.verdict.owner_message || "Não conseguimos confirmar os dados do cadastro.";
    // A decisão vale só para a loja que o agente viu. Com a linha da loja travada, uma edição ou
    // entrou antes (e aparece na comparação) ou espera e pede a própria conferência depois.
    const { changed, approved, rejected } = await db.$transaction(async (tx) => {
      await lockStore(tx, storeId);
      const now = await tx.store.findUniqueOrThrow({ where: { id: storeId } });
      const changed = now.status === "PENDING" ? keyFieldsChanged(facts.seen, now) : liveRecheckNeeded(facts.seen, now);
      // o selo de verificada não sai daqui: nome do sócio e telefone da Receita são públicos e
      // não provam que quem cadastrou é o dono. Só o admin concede o selo (Admin › Lojas).
      const act = pending && !changed && now.status === "PENDING" && !now.deletedAt;
      const approved = act && outcome === "AUTO_APPROVED";
      const rejected = act && outcome === "AUTO_REJECTED";
      if (approved) await tx.store.update({ where: { id: storeId }, data: { status: "ACTIVE" } });
      if (rejected) await tx.store.update({ where: { id: storeId }, data: { status: "REJECTED", rejectReason: ownerReason } });
      await tx.storeVerification.update({
        where: { id: row.id },
        data: {
          // falha, e não parecer: assim o painel, o admin e o cron conferem de novo (needsVerification)
          ...(changed ? { status: "ERROR", outcome: "REVIEW", error: CHANGED_ERROR } : { status: "DONE", outcome }),
          verdict: result.verdict.verdict,
          confidence: result.verdict.confidence,
          risk: result.verdict.risk,
          prohibited: result.verdict.prohibited,
          summary: result.verdict.summary,
          checks: [...baseChecks, ...points],
          sources: result.sources,
          model: result.model,
          finishedAt: new Date(),
        },
      });
      return { changed, approved, rejected };
    });

    if (approved) {
      // rodando depois da página (after) o Next pode recusar a revalidação: o cache curto expira sozinho
      try {
        revalidatePath("/", "layout");
      } catch {}
      await notifyOwnerApproved(store);
    }
    if (rejected) await notifyOwnerRejected(store, ownerReason);

    const reason = facts.hardFlags[0] ?? (result.verdict.prohibited ? "Pode vender algo proibido." : result.verdict.summary);
    // loja já no ar reconferida depois de editar: nunca sai do ar sozinha; com problema, o admin revisa
    const flagged = !pending && store.status === "ACTIVE" && (result.verdict.prohibited || result.verdict.verdict === "REJECT");
    if (flagged)
      await notifyAdmins({
        title: `Loja no ar para revisar · ${store.name}`,
        body: `${store.city}. Depois de uma edição, o agente estranhou: ${reason}`.slice(0, 180),
        url: link,
        tag: `vitraa-loja-${storeId}`,
      });
    if (changed) {
      // como numa falha: só a primeira vez avisa, porque a nova conferência é automática
      if (pending && !hadResult && !hadError)
        await notifyAdmins({
          title: `Loja nova para revisar · ${store.name}`,
          body: `O lojista mudou os dados durante a verificação. Ela vai ser refeita sozinha. ${nextStep()}`,
          url: link,
          tag: `vitraa-loja-${storeId}`,
        });
      return { outcome: "REVIEW" as Outcome, changed, approved, rejected, flagged };
    }
    if (rejected)
      await notifyAdmins({
        title: `Loja recusada pelo agente · ${store.name}`,
        body: `${store.city}. ${result.verdict.summary} Se for engano, aprove na página da loja.`.slice(0, 180),
        url: link,
        tag: `vitraa-loja-${storeId}`,
      });
    else if (pending && (approved || !hadResult))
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
    return { outcome, approved, rejected, flagged };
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
        body: `A verificação automática falhou agora e vai tentar de novo sozinha. ${nextStep()}`,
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

/**
 * Avisa o lojista que a loja entrou no ar (pelo agente ou pelo admin), no celular e por e-mail: em análise,
 * o painel ainda não convida a ligar os avisos do celular, então o push quase nunca tem para onde ir. Nunca lança.
 * Loja que ainda não tem o que vender recebe o próximo passo: cadastrar os primeiros itens.
 */
export async function notifyOwnerApproved(store: { id: string; name: string; ownerId: string; owner: { email: string } }) {
  const missing = await db.store
    .findUnique({
      where: { id: store.id },
      select: { catalogOnRequest: true, sellsVehicles: true, offersServices: true, category: { select: { slug: true } }, _count: { select: { products: true } } },
    })
    .then((s) => s && missingItems(s, s._count.products))
    .catch((e) => {
      console.error("itens da loja aprovada", e);
      return null;
    });
  const path = missing ? "/painel/produtos" : "/painel";
  await sendPushToUser(store.ownerId, {
    title: "Sua loja foi aprovada!",
    body: `${store.name} já aparece no Vitraa. ${missing ? `Agora cadastre seus primeiros ${missing}.` : "Capriche nas fotos e nos produtos."}`,
    url: path,
    tag: "vitraa-loja-aprovada",
  }).catch((e) => console.error("push: loja aprovada", e));
  const mail = buttonEmail({
    eyebrow: "Cadastro da loja",
    title: `${store.name} está no ar`,
    intro: missing
      ? `Sua loja foi aprovada! ${store.name} já aparece no Vitraa, mas ainda não tem nenhum ${missing === "serviços" ? "serviço" : "produto"}. Cadastre os primeiros, com foto e preço, para o cliente saber o que pedir.`
      : `Sua loja foi aprovada! ${store.name} já aparece no Vitraa e os clientes podem ver a sua página. Confira se o horário, os preços e as fotos estão certos.`,
    button: missing ? `Cadastrar ${missing}` : "Abrir o painel",
    url: `${siteUrl()}${path}`,
    outro: "Precisa mudar alguma coisa? Você edita tudo pelo painel, a qualquer hora.",
  });
  await sendEmail(store.owner.email, `Sua loja foi aprovada · ${store.name}`.slice(0, 150), mail.html, mail.text).catch(() => false);
}

/** Avisa o lojista da recusa (celular e e-mail), com o motivo e o caminho para pedir revisão */
export async function notifyOwnerRejected(store: { name: string; ownerId: string; owner: { email: string } }, reason: string) {
  await sendPushToUser(store.ownerId, {
    title: "Não conseguimos aprovar sua loja",
    body: `${reason} Se for engano, fale com o suporte.`.slice(0, 180),
    url: "/painel",
    tag: "vitraa-loja-recusada",
  }).catch((e) => console.error("push: loja recusada", e));
  const mail = buttonEmail({
    eyebrow: "Cadastro da loja",
    title: `Não conseguimos aprovar ${store.name}`,
    intro: reason,
    button: "Abrir o painel",
    url: `${siteUrl()}/painel`,
    outro: "Se achar que é engano, responda este e-mail ou fale com o suporte: uma pessoa revê o cadastro.",
  });
  await sendEmail(store.owner.email, `Cadastro da loja ${store.name}`.slice(0, 150), mail.html, mail.text).catch(() => false);
}

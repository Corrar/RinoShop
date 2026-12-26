import "server-only";
import { randomBytes } from "node:crypto";
import QRCode from "qrcode";
import { db } from "./db";
import { getSettings } from "./settings";
import { dayStart, localDayKey } from "./dates";
import { pixKeyForPayload } from "./pix-key";
import { buildPixPayload } from "./pix-code";
import { adPlaceName, adPlaces, adPlaceWhere, remainingSlots } from "./ad-slots";

/**
 * Pagamentos do Vitraa (destaques pagos e assinaturas).
 *
 * O resto do app só conversa com a interface `PaymentProvider` abaixo. O provedor
 * é escolhido pela variável de ambiente `PAYMENT_PROVIDER`:
 *
 *   PAYMENT_PROVIDER=manual       (padrão em produção) — PIX real com a chave do admin
 *                                 (Configurações), QR Code legível por qualquer banco.
 *                                 "Já paguei" só avisa; o admin confere o extrato e
 *                                 confirma em Financeiro → "PIX aguardando conferência".
 *   PAYMENT_PROVIDER=mock         (padrão em desenvolvimento) — "Já paguei" confirma na
 *                                 hora. Bloqueado em produção, a não ser com
 *                                 ALLOW_MOCK_PAYMENTS=1. Nome desconhecido cai no manual.
 *
 * Só esses dois existem hoje: qualquer outro valor cai no manual (nunca num modo
 * que confirma sozinho). Não há gateway nem webhook de PIX automático ainda.
 *
 * Para plugar um gateway (Mercado Pago, Asaas, Efí…): implemente `PaymentProvider`
 * (createCharge/getCharge/getChargeStatus), registre-o em `getPaymentProvider()` e
 * crie uma rota de webhook (ex.: src/app/api/pagamentos/webhook/route.ts) que valida
 * a assinatura do gateway, encontra a Transaction por `externalId` e chama
 * `settleTransaction(id)`. O botão "Já paguei" continua valendo: consulta
 * `getChargeStatus` e só libera quando o gateway disser PAID. `confirmCharge` existe
 * apenas no mock.
 */

export type ChargeStatus = "PENDING" | "PAID" | "EXPIRED" | "FAILED";

export type Charge = {
  externalId: string;
  pixCopyPaste: string;
  qrCodeSvg?: string;
  expiresAt: Date;
};

export type CreateChargeInput = {
  /** centavos */
  amount: number;
  description: string;
  /** nosso id de referência (ex.: id da Transaction) */
  reference: string;
};

export interface PaymentProvider {
  readonly name: string;
  createCharge(input: CreateChargeInput): Promise<Charge>;
  /** Recupera um charge já criado (para reexibir o QR/copia-e-cola). */
  getCharge(externalId: string): Promise<Charge | null>;
  getChargeStatus(externalId: string): Promise<ChargeStatus>;
  /** Somente provedores de teste: força a confirmação do pagamento. */
  confirmCharge?(externalId: string): Promise<ChargeStatus>;
}

/** Taxa aproximada do gateway sobre PIX (0,99%) */
export const GATEWAY_FEE_RATE = 0.0099;
/** Validade do código PIX */
export const CHARGE_TTL_MINUTES = 30;

// BR Code (PIX copia-e-cola): gerador puro em ./pix-code, compartilhado com o Pix do pedido
export { buildPixPayload } from "./pix-code";

/** QR Code de verdade (SVG) para o PIX copia-e-cola — qualquer app de banco lê. */
export async function pixQrSvg(payload: string) {
  return QRCode.toString(payload, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#0B0B0B", light: "#FFFFFF" } });
}

// ---------------------------------------------------------------------------
// Provedores SEM gateway: tudo é derivável do externalId
// externalId = <manual|mock>_<reference>_<amount>_<createdAtMs>_<nonce>
// ---------------------------------------------------------------------------
const EXTERNAL_ID = /^(manual|mock)_([A-Za-z0-9]+)_(\d+)_(\d+)_([a-f0-9]+)$/;

function parseExternalId(externalId: string) {
  const m = EXTERNAL_ID.exec(externalId);
  if (!m) return null;
  return { kind: m[1], reference: m[2], amount: Number(m[3]), createdAt: Number(m[4]), nonce: m[5] };
}

/** "RS" + id da transação: aparece no extrato do banco e permite conferir quem pagou. */
export const pixReference = (transactionId: string) => `RS${transactionId.replace(/[^A-Za-z0-9]/g, "")}`.slice(0, 25);

export class PixKeyMissingError extends Error {
  constructor() {
    super("A chave PIX da plataforma ainda não foi configurada.");
  }
}

function createStaticPixProvider(kind: "manual" | "mock"): PaymentProvider {
  async function build(externalId: string): Promise<Charge | null> {
    const p = parseExternalId(externalId);
    if (!p || p.kind !== kind) return null;
    const settings = await getSettings();
    const key = pixKeyForPayload(settings.pixKey) || (kind === "mock" ? "financeiro@vitraa.com.br" : "");
    if (!key) throw new PixKeyMissingError();
    const pixCopyPaste = buildPixPayload({
      key,
      amount: p.amount,
      txid: pixReference(p.reference),
      merchantName: settings.platformName || "Vitraa",
      info: "Vitraa",
    });
    return {
      externalId,
      pixCopyPaste,
      qrCodeSvg: await pixQrSvg(pixCopyPaste),
      // PIX manual não vence sozinho: a cobrança fica aberta até ser paga ou cancelada
      expiresAt: new Date(p.createdAt + (kind === "mock" ? CHARGE_TTL_MINUTES * 60_000 : MANUAL_TTL_DAYS * DAY)),
    };
  }

  return {
    name: kind,
    async createCharge({ amount, reference }) {
      if (kind === "manual" && !(await getSettings()).pixKey.trim()) throw new PixKeyMissingError();
      const ref = reference.replace(/[^A-Za-z0-9]/g, "");
      const externalId = `${kind}_${ref}_${Math.max(0, Math.round(amount))}_${Date.now()}_${randomBytes(4).toString("hex")}`;
      return (await build(externalId))!;
    },
    getCharge: build,
    async getChargeStatus(externalId) {
      const p = parseExternalId(externalId);
      if (!p || p.kind !== kind) return "FAILED";
      const ttl = kind === "mock" ? CHARGE_TTL_MINUTES * 60_000 : MANUAL_TTL_DAYS * DAY;
      return Date.now() > p.createdAt + ttl ? "EXPIRED" : "PENDING";
    },
    // Só o mock confirma sozinho. No manual, quem confirma é o admin ao ver o PIX na conta.
    ...(kind === "mock"
      ? { confirmCharge: async (externalId: string) => (parseExternalId(externalId) ? ("PAID" as const) : ("FAILED" as const)) }
      : {}),
  };
}

/** Dias que um PIX manual fica disponível para pagamento */
export const MANUAL_TTL_DAYS = 7;

/** Demonstração (confirmação instantânea) só fora de produção ou com liberação explícita. */
export const mockAllowed = () => process.env.NODE_ENV !== "production" || process.env.ALLOW_MOCK_PAYMENTS === "1";

let provider: PaymentProvider | null = null;

export function getPaymentProvider(): PaymentProvider {
  if (provider) return provider;
  const requested = (process.env.PAYMENT_PROVIDER ?? (mockAllowed() ? "mock" : "manual")).toLowerCase();
  switch (requested) {
    case "mock":
      if (mockAllowed()) {
        provider = createStaticPixProvider("mock");
        break;
      }
      console.warn("PAYMENT_PROVIDER=mock bloqueado em produção — usando PIX manual.");
      provider = createStaticPixProvider("manual");
      break;
    case "manual":
      provider = createStaticPixProvider("manual");
      break;
    default:
      // nunca cair num modo que confirma sozinho por engano de configuração
      console.warn(`PAYMENT_PROVIDER="${requested}" ainda não implementado — usando PIX manual.`);
      provider = createStaticPixProvider("manual");
  }
  return provider;
}

export const isMockPayments = () => getPaymentProvider().name === "mock";
export const isManualPayments = () => getPaymentProvider().name === "manual";

/** null = dá para cobrar; string = motivo para mostrar ao lojista. */
export async function paymentsUnavailable(): Promise<string | null> {
  if (isManualPayments() && !(await getSettings()).pixKey.trim())
    return "Os pagamentos ainda não estão abertos: a chave PIX do Vitraa não foi configurada. Fale com o suporte.";
  return null;
}

/** Lê o charge sem derrubar a página quando a chave PIX some da configuração. */
export async function safeGetCharge(externalId: string) {
  try {
    return { charge: await getPaymentProvider().getCharge(externalId), error: null };
  } catch (e) {
    if (e instanceof PixKeyMissingError) return { charge: null, error: e.message };
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Liquidação: "Já paguei" (mock/gateway), webhook ou admin confirmando o PIX manual
// ---------------------------------------------------------------------------
const DAY = 86_400_000;

/** na descrição da mensalidade paga com o teste ainda correndo (ver settleTransaction e o estorno) */
const AFTER_TRIAL = "depois do teste";

export type SettleResult = {
  status: "PAID" | "ALREADY_PAID";
  /** avisos para quem confirmou (ex.: destaque precisou mudar de data) */
  notes: string[];
};

/**
 * Marca a transação como PAGA e aplica o efeito dela, numa única transação do banco:
 * - AD: destaque vai para PENDING_REVIEW. Se a data de início já passou, o período é
 *   deslocado para começar hoje (mesma quantidade de dias). Se não houver vaga, o
 *   destaque fica em análise com aviso para o admin esperar uma vaga ou recusar (que estorna).
 * - SUBSCRIPTION: plano comprado ACTIVE por 30 dias. Renovar o mesmo plano soma ao
 *   período atual; pagar durante o teste do mesmo plano soma ao fim do teste; trocar de
 *   plano começa um período novo (sem "empilhar" meses).
 *
 * Seguro contra corrida: só um chamador consegue tirar a transação de PENDING
 * (updateMany condicional); os outros recebem ALREADY_PAID e não repetem o efeito.
 */
export async function settleTransaction(
  transactionId: string,
  { allowFailed = false }: { allowFailed?: boolean } = {},
): Promise<SettleResult> {
  return db.$transaction(async (tx) => {
    const t = await tx.transaction.findUnique({ where: { id: transactionId } });
    if (!t) throw new SettleError("Transação não encontrada.");
    if (t.status === "PAID") return { status: "ALREADY_PAID", notes: [] };
    const from = allowFailed ? ["PENDING", "FAILED"] : ["PENDING"];
    if (!from.includes(t.status)) throw new SettleError("Esta cobrança não está mais aberta.");

    const now = new Date();
    const claim = await tx.transaction.updateMany({
      where: { id: t.id, status: { in: from } },
      data: { status: "PAID", paidAt: now, fee: t.method === "PIX" && !isManualPayments() ? Math.round(t.amount * GATEWAY_FEE_RATE) : 0 },
    });
    if (claim.count === 0) {
      const again = await tx.transaction.findUnique({ where: { id: t.id }, select: { status: true } });
      if (again?.status === "PAID") return { status: "ALREADY_PAID", notes: [] };
      throw new SettleError("Esta cobrança não está mais aberta.");
    }

    const notes: string[] = [];

    if (t.type === "AD" && t.promotionId) {
      const promo = await tx.promotion.findUnique({
        where: { id: t.promotionId },
        include: { adProduct: true, store: { select: { city: true, state: true, categoryId: true, category: { select: { name: true } } } } },
      });
      if (promo && ["PENDING_PAYMENT", "CANCELLED"].includes(promo.status)) {
        let { startsAt, endsAt } = promo;
        const todayStart = dayStart(localDayKey(now));
        if (startsAt < todayStart) {
          startsAt = todayStart;
          endsAt = new Date(todayStart.getTime() + promo.days * DAY);
          notes.push("A data de início já tinha passado: o destaque foi remarcado para começar hoje, com os mesmos dias.");
        }
        const overlapping = await tx.promotion.findMany({
          where: {
            adProductId: promo.adProductId,
            id: { not: promo.id },
            status: { in: ["ACTIVE", "PENDING_REVIEW"] },
            // a mesma conta do assistente: só quem disputa o lugar na cidade (e na categoria)
            store: adPlaceWhere(promo.adProduct.type, promo.store),
            startsAt: { lt: endsAt },
            endsAt: { gt: startsAt },
          },
          select: { startsAt: true, endsAt: true },
        });
        if (remainingSlots(overlapping, adPlaces(promo.adProduct), startsAt, endsAt) <= 0) {
          const place = adPlaceName(promo.adProduct.type, promo.store);
          notes.push(`Sem vaga livre em ${place} em parte do período: aprove quando abrir uma vaga ou recuse o destaque, que estorna o pagamento.`);
        }
        await tx.promotion.update({
          where: { id: promo.id },
          data: { status: "PENDING_REVIEW", startsAt, endsAt },
        });
      }
    }

    if (t.type === "SUBSCRIPTION") {
      const sub = t.subscriptionId
        ? await tx.subscription.findUnique({ where: { id: t.subscriptionId } })
        : t.storeId
          ? await tx.subscription.findUnique({ where: { storeId: t.storeId } })
          : null;
      if (sub) {
        const slug = /\(([a-z0-9-]+)\)$/.exec(t.description)?.[1];
        const plan =
          (t.planId && (await tx.plan.findUnique({ where: { id: t.planId } }))) ||
          (slug && (await tx.plan.findUnique({ where: { slug } }))) ||
          null;
        const planId = plan?.id ?? sub.planId;
        const samePlan = sub.planId === planId;
        const running = ["ACTIVE", "TRIAL"].includes(sub.status) && sub.currentPeriodEnd && sub.currentPeriodEnd > now;
        // renovar o mesmo plano soma (no teste, os 30 dias começam quando ele acaba); trocar de plano começa do zero
        const base = running && samePlan ? sub.currentPeriodEnd! : now;
        // cortesia sem data para vencer continua assim: pagar não pode encurtar o plano
        const endless = samePlan && sub.status === "ACTIVE" && !sub.currentPeriodEnd;
        await tx.subscription.update({
          where: { id: sub.id },
          data: { status: "ACTIVE", planId, currentPeriodEnd: endless ? null : new Date(base.getTime() + 30 * DAY) },
        });
        // fica no livro-caixa que havia teste correndo: o estorno devolve a loja ao teste
        if (running && samePlan && sub.status === "TRIAL")
          await tx.transaction.update({
            where: { id: t.id },
            data: { description: t.description.replace(/( \([a-z0-9-]+\))?$/, ` ${AFTER_TRIAL}$1`) },
          });
      }
    }
    return { status: "PAID", notes };
  });
}

/**
 * Desfaz o efeito de uma transação estornada:
 * - AD: o destaque sai do ar (CANCELLED), a não ser que já tenha terminado.
 * - SUBSCRIPTION: tira os 30 dias pagos; se o período acabar, a loja volta ao plano grátis.
 *   Se o que sobra é só o teste que corria antes de pagar, a assinatura volta a ser teste.
 */
export async function refundTransactionEffects(transactionId: string) {
  return db.$transaction(async (tx) => {
    const claim = await tx.transaction.updateMany({ where: { id: transactionId, status: "PAID" }, data: { status: "REFUNDED" } });
    if (claim.count === 0) throw new SettleError("Só é possível estornar transações pagas.");
    const t = (await tx.transaction.findUnique({ where: { id: transactionId } }))!;
    const now = new Date();
    if (t.type === "AD" && t.promotionId) {
      await tx.promotion.updateMany({
        where: { id: t.promotionId, status: { in: ["PENDING_REVIEW", "ACTIVE"] } },
        data: { status: "CANCELLED" },
      });
    }
    if (t.type === "SUBSCRIPTION" && t.storeId) {
      const sub = await tx.subscription.findUnique({ where: { storeId: t.storeId } });
      // só encurta se o estorno for do plano em vigor (pagamento antigo de outro plano não mexe)
      if (sub?.status === "ACTIVE" && sub.currentPeriodEnd && (!t.planId || t.planId === sub.planId)) {
        const end = new Date(sub.currentPeriodEnd.getTime() - 30 * DAY);
        if (end > now) {
          // esta mensalidade ou uma já estornada foi paga no teste, e nenhuma paga depois dela continua valendo?
          const inTrial = await tx.transaction.findFirst({
            where: { storeId: t.storeId, type: "SUBSCRIPTION", status: "REFUNDED", planId: sub.planId, description: { contains: AFTER_TRIAL } },
            orderBy: { paidAt: "desc" },
            select: { paidAt: true },
          });
          const stillPaid =
            !inTrial?.paidAt ||
            (await tx.transaction.count({ where: { storeId: t.storeId, type: "SUBSCRIPTION", status: "PAID", paidAt: { gte: inTrial.paidAt } } })) > 0;
          await tx.subscription.update({ where: { id: sub.id }, data: { currentPeriodEnd: end, ...(stillPaid ? {} : { status: "TRIAL" }) } });
        } else {
          const settings = await tx.settings.findUnique({ where: { id: "global" } });
          const free = await freePlanId(tx, settings?.defaultPlanId ?? null);
          await tx.subscription.update({
            where: { id: sub.id },
            data: { status: "FREE", currentPeriodEnd: null, ...(free ? { planId: free } : {}) },
          });
        }
      }
    }
    return t;
  });
}

/** Plano gratuito da plataforma: o padrão configurado (se for grátis) ou o mais barato de preço zero. */
export async function freePlanId(
  client: Pick<typeof db, "plan"> = db,
  defaultPlanId: string | null = null,
): Promise<string | null> {
  if (defaultPlanId) {
    const p = await client.plan.findUnique({ where: { id: defaultPlanId }, select: { id: true, priceMonthly: true } });
    if (p && p.priceMonthly <= 0) return p.id;
  }
  const free = await client.plan.findFirst({ where: { priceMonthly: { lte: 0 } }, orderBy: { sortOrder: "asc" }, select: { id: true } });
  return free?.id ?? null;
}

export class SettleError extends Error {}

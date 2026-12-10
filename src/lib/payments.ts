import "server-only";
import { randomBytes } from "node:crypto";
import QRCode from "qrcode";
import { db } from "./db";
import { getSettings } from "./settings";
import { dayStart, localDayKey } from "./dates";

/**
 * Pagamentos do PedeRino (destaques pagos e assinaturas).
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
 *   PAYMENT_PROVIDER=mercadopago  — POST /v1/payments com payment_method_id "pix"
 *                                 (MERCADOPAGO_ACCESS_TOKEN). O copia-e-cola vem em
 *                                 point_of_interaction.transaction_data.qr_code e o QR
 *                                 em qr_code_base64. Status por GET /v1/payments/{id}.
 *   PAYMENT_PROVIDER=asaas        — POST /v3/payments (billingType "PIX") + GET
 *                                 /v3/payments/{id}/pixQrCode (ASAAS_API_KEY).
 *   PAYMENT_PROVIDER=stripe       — PaymentIntent com payment_method_types ["pix"]
 *                                 (STRIPE_SECRET_KEY); next_action.pix_display_qr_code.
 *
 * Para plugar um gateway real: implemente `PaymentProvider` (createCharge/getCharge/
 * getChargeStatus), registre-o em `getPaymentProvider()` e crie uma rota de webhook
 * (ex.: src/app/api/pagamentos/webhook/route.ts) que valida a assinatura do gateway,
 * encontra a Transaction por `externalId` e chama `settleTransaction(id)`. O botão
 * "Já paguei" continua funcionando: ele consulta `getChargeStatus` e só libera
 * quando o gateway disser PAID. `confirmCharge` existe apenas no mock/sandbox.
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

// ---------------------------------------------------------------------------
// BR Code (PIX copia-e-cola) — formato EMV real, com CRC16-CCITT
// ---------------------------------------------------------------------------
const emv = (id: string, value: string) => `${id}${String(value.length).padStart(2, "0")}${value}`;

function crc16(payload: string) {
  let crc = 0xffff;
  for (const byte of Buffer.from(payload, "utf8")) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

const ascii = (s: string, max: number) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9 .\-]/g, "")
    .slice(0, max)
    .trim() || "PEDERINO";

export function buildPixPayload({
  key,
  amount,
  txid,
  merchantName = "PEDERINO",
  city = "RINOPOLIS",
  info,
}: {
  key: string;
  amount: number;
  txid: string;
  merchantName?: string;
  city?: string;
  info?: string;
}) {
  const account = emv("00", "br.gov.bcb.pix") + emv("01", key) + (info ? emv("02", ascii(info, 40)) : "");
  const body =
    emv("00", "01") +
    emv("26", account) +
    emv("52", "0000") +
    emv("53", "986") +
    emv("54", (amount / 100).toFixed(2)) +
    emv("58", "BR") +
    emv("59", ascii(merchantName, 25)) +
    emv("60", ascii(city, 15)) +
    emv("62", emv("05", txid.replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***")) +
    "6304";
  return body + crc16(body);
}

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
    const key = settings.pixKey.trim() || (kind === "mock" ? "financeiro@pederino.com.br" : "");
    if (!key) throw new PixKeyMissingError();
    const pixCopyPaste = buildPixPayload({
      key,
      amount: p.amount,
      txid: pixReference(p.reference),
      merchantName: settings.platformName || "PedeRino",
      info: "PedeRino",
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
    // case "mercadopago": provider = createMercadoPagoProvider(); break;
    // case "asaas": provider = createAsaasProvider(); break;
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
    return "Os pagamentos ainda não estão abertos: a chave PIX do PedeRino não foi configurada. Fale com o suporte.";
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

export type SettleResult = {
  status: "PAID" | "ALREADY_PAID";
  /** avisos para quem confirmou (ex.: destaque precisou mudar de data) */
  notes: string[];
};

/**
 * Marca a transação como PAGA e aplica o efeito dela, numa única transação do banco:
 * - AD: destaque vai para PENDING_REVIEW. Se a data de início já passou, o período é
 *   deslocado para começar hoje (mesma quantidade de dias). Se não houver vaga, o
 *   destaque fica em análise com aviso para o admin reagendar ou estornar.
 * - SUBSCRIPTION: plano comprado ACTIVE por 30 dias. Renovar o mesmo plano soma ao
 *   período atual; trocar de plano começa um período novo (sem "empilhar" meses).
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
      const promo = await tx.promotion.findUnique({ where: { id: t.promotionId }, include: { adProduct: true } });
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
            startsAt: { lt: endsAt },
            endsAt: { gt: startsAt },
          },
          select: { startsAt: true, endsAt: true },
        });
        let peak = 0;
        for (let d = startsAt.getTime(); d < endsAt.getTime(); d += DAY) {
          const dEnd = Math.min(d + DAY, endsAt.getTime());
          peak = Math.max(peak, overlapping.filter((o) => o.startsAt.getTime() < dEnd && o.endsAt.getTime() > d).length);
        }
        if (peak >= promo.adProduct.maxActive) {
          notes.push("Sem vaga livre em parte do período: reagende o destaque ao aprovar ou faça o estorno.");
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
        const running = sub.status === "ACTIVE" && sub.currentPeriodEnd && sub.currentPeriodEnd > now;
        // renovar o mesmo plano soma; trocar de plano começa do zero
        const base = running && sub.planId === planId ? sub.currentPeriodEnd! : now;
        await tx.subscription.update({
          where: { id: sub.id },
          data: { status: "ACTIVE", planId, currentPeriodEnd: new Date(base.getTime() + 30 * DAY) },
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
      if (sub?.status === "ACTIVE" && sub.currentPeriodEnd) {
        const end = new Date(sub.currentPeriodEnd.getTime() - 30 * DAY);
        if (end > now) {
          await tx.subscription.update({ where: { id: sub.id }, data: { currentPeriodEnd: end } });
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

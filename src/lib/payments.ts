import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { db } from "./db";
import { getSettings } from "./settings";

/**
 * Pagamentos do RinoShop (destaques pagos e assinaturas).
 *
 * O resto do app só conversa com a interface `PaymentProvider` abaixo. O provedor
 * é escolhido pela variável de ambiente `PAYMENT_PROVIDER`:
 *
 *   PAYMENT_PROVIDER=mock         (padrão) — gera um PIX de demonstração e o botão
 *                                 "Já paguei" confirma na hora. Use em dev/lançamento.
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
    .trim() || "RINOSHOP";

export function buildPixPayload({
  key,
  amount,
  txid,
  merchantName = "RINOSHOP",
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

/**
 * SVG com aparência de QR Code gerado de forma determinística a partir do payload.
 * NÃO é um QR legível — serve só para o modo demonstração. Gateways reais devolvem
 * o QR verdadeiro (base64/svg) e ele deve ser exibido no lugar deste.
 */
export function demoQrSvg(payload: string, size = 29) {
  const bits: boolean[] = [];
  let seed = createHash("sha256").update(payload).digest();
  while (bits.length < size * size) {
    for (const b of seed) for (let i = 0; i < 8; i++) bits.push(((b >> i) & 1) === 1);
    seed = createHash("sha256").update(seed).digest();
  }
  const finder = (x: number, y: number) => {
    for (const [fx, fy] of [
      [0, 0],
      [size - 7, 0],
      [0, size - 7],
    ]) {
      const dx = x - fx;
      const dy = y - fy;
      if (dx >= -1 && dx <= 7 && dy >= -1 && dy <= 7) {
        if (dx < 0 || dy < 0 || dx > 6 || dy > 6) return 0; // margem branca
        const edge = dx === 0 || dy === 0 || dx === 6 || dy === 6;
        const core = dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4;
        return edge || core ? 1 : 0;
      }
    }
    return -1;
  };
  let rects = "";
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const f = finder(x, y);
      const on = f === -1 ? bits[y * size + x] : f === 1;
      if (on) rects += `<rect x="${x}" y="${y}" width="1.02" height="1.02"/>`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 ${size + 4} ${size + 4}" shape-rendering="crispEdges" role="img" aria-label="QR Code PIX (demonstração)"><rect x="-2" y="-2" width="${size + 4}" height="${size + 4}" fill="#fff"/><g fill="#0B0B0B">${rects}</g></svg>`;
}

// ---------------------------------------------------------------------------
// Provedor MOCK — sem estado: tudo é derivável do externalId
// externalId = mock_<reference>_<amount>_<createdAtMs>_<nonce>
// ---------------------------------------------------------------------------
function createMockProvider(): PaymentProvider {
  const parse = (externalId: string) => {
    const m = /^mock_([A-Za-z0-9]+)_(\d+)_(\d+)_([a-f0-9]+)$/.exec(externalId);
    if (!m) return null;
    return { reference: m[1], amount: Number(m[2]), createdAt: Number(m[3]), nonce: m[4] };
  };

  async function build(externalId: string): Promise<Charge | null> {
    const p = parse(externalId);
    if (!p) return null;
    const settings = await getSettings();
    const pixCopyPaste = buildPixPayload({
      key: settings.pixKey || "financeiro@rinoshop.app",
      amount: p.amount,
      txid: `RS${p.reference}`.slice(0, 25),
      merchantName: settings.platformName || "RinoShop",
      info: "RinoShop",
    });
    return {
      externalId,
      pixCopyPaste,
      qrCodeSvg: demoQrSvg(pixCopyPaste + p.nonce),
      expiresAt: new Date(p.createdAt + CHARGE_TTL_MINUTES * 60_000),
    };
  }

  return {
    name: "mock",
    async createCharge({ amount, reference }) {
      const ref = reference.replace(/[^A-Za-z0-9]/g, "");
      const externalId = `mock_${ref}_${Math.max(0, Math.round(amount))}_${Date.now()}_${randomBytes(4).toString("hex")}`;
      return (await build(externalId))!;
    },
    getCharge: build,
    async getChargeStatus(externalId) {
      const p = parse(externalId);
      if (!p) return "FAILED";
      return Date.now() > p.createdAt + CHARGE_TTL_MINUTES * 60_000 ? "EXPIRED" : "PENDING";
    },
    async confirmCharge(externalId) {
      // No mock, "Já paguei" sempre confirma (mesmo com o código vencido não há cobrança real).
      return parse(externalId) ? "PAID" : "FAILED";
    },
  };
}

let provider: PaymentProvider | null = null;

export function getPaymentProvider(): PaymentProvider {
  if (provider) return provider;
  const name = (process.env.PAYMENT_PROVIDER ?? "mock").toLowerCase();
  switch (name) {
    // case "mercadopago": provider = createMercadoPagoProvider(); break;
    // case "asaas": provider = createAsaasProvider(); break;
    // case "stripe": provider = createStripeProvider(); break;
    case "mock":
      provider = createMockProvider();
      break;
    default:
      console.warn(`PAYMENT_PROVIDER="${name}" ainda não implementado — usando mock.`);
      provider = createMockProvider();
  }
  return provider;
}

export const isMockPayments = () => getPaymentProvider().name === "mock";

// ---------------------------------------------------------------------------
// Liquidação: chamada pelo "Já paguei" (após o gateway confirmar) ou por webhook
// ---------------------------------------------------------------------------
const DAY = 86_400_000;

/**
 * Marca a transação como PAGA e aplica o efeito dela:
 * - AD: destaque vai para PENDING_REVIEW (o admin aprova e coloca no ar).
 * - SUBSCRIPTION: assinatura ACTIVE no plano comprado, +30 dias.
 * Idempotente: se já estiver paga, não faz nada.
 */
export async function settleTransaction(transactionId: string) {
  return db.$transaction(async (tx) => {
    const t = await tx.transaction.findUnique({ where: { id: transactionId } });
    if (!t) throw new Error("Transação não encontrada");
    if (t.status === "PAID") return t;
    if (t.status !== "PENDING") throw new Error("Esta cobrança não está mais aberta.");

    const paid = await tx.transaction.update({
      where: { id: t.id },
      data: { status: "PAID", paidAt: new Date(), fee: Math.round(t.amount * GATEWAY_FEE_RATE) },
    });

    if (t.type === "AD" && t.promotionId) {
      await tx.promotion.updateMany({
        where: { id: t.promotionId, status: "PENDING_PAYMENT" },
        data: { status: "PENDING_REVIEW" },
      });
    }

    if (t.type === "SUBSCRIPTION" && t.subscriptionId) {
      const sub = await tx.subscription.findUnique({ where: { id: t.subscriptionId } });
      if (sub) {
        const slug = /\(([a-z0-9-]+)\)$/.exec(t.description)?.[1];
        const plan =
          (slug && (await tx.plan.findUnique({ where: { slug } }))) ||
          (await tx.plan.findFirst({ where: { priceMonthly: t.amount, active: true } }));
        const base =
          sub.status === "ACTIVE" && sub.currentPeriodEnd && sub.currentPeriodEnd > new Date()
            ? sub.currentPeriodEnd
            : new Date();
        await tx.subscription.update({
          where: { id: sub.id },
          data: {
            status: "ACTIVE",
            planId: plan?.id ?? sub.planId,
            currentPeriodEnd: new Date(base.getTime() + 30 * DAY),
          },
        });
      }
    }
    return paid;
  });
}

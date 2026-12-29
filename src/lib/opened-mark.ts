import "server-only";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";

/**
 * Editar regrava a tela inteira. Com ela aberta desde cedo, mudar uma palavra devolvia o preço antigo por cima do que
 * outro aparelho já tinha trocado. A tela leva um código de cada campo de quando abriu (openedMark, no campo escondido
 * de components/painel/opened-mark.tsx); ao salvar, com o registro relido e a loja travada, elsewhereText diz o que
 * mudou no banco desde então. Não usa updatedAt: todo pedido que baixa o estoque mexe nele.
 */

/** coluna que a tela regrava → o nome dela na mensagem */
type Fields = Record<string, string>;
type Row = Record<string, unknown>;

const PRODUCT = {
  name: "nome", description: "descrição", imageUrl: "foto",
  price: "preço", promoPrice: "promoção", priceType: "jeito de cobrar", measure: "jeito de cobrar", course: "jeito de cobrar",
  options: "opções", build: "quantos vêm", comboItems: "combo", questions: "perguntas", saleHours: "horário de venda", leadTimeDays: "prazo da encomenda",
  serves: "quantas pessoas serve", durationMin: "duração", returnDays: "hora de voltar",
  section: "seção", tags: "etiquetas", featured: "destaque", requiresPrescription: "receita médica",
} satisfies { [K in keyof Prisma.ProductUncheckedCreateInput]?: string };

const WHEN = "quando vale";
const PRIZE = "desconto";
const DEAL = {
  title: "nome", description: "descrição", imageUrl: "arte",
  days: WHEN, startDay: WHEN, endDay: WHEN, from: WHEN, to: WHEN,
  sections: "o que participa", productIds: "o que participa",
  getSections: "o que o cliente leva", getProductIds: "o que o cliente leva", getQty: "o que o cliente leva",
  discountType: PRIZE, discountValue: PRIZE, getKind: PRIZE, payQty: PRIZE, minQty: PRIZE, each: PRIZE, tiers: PRIZE, maxOff: PRIZE,
  minTotal: "pedido mínimo", payWith: "forma de pagamento", receive: "entrega ou retirada",
} satisfies { [K in keyof Prisma.StoreDealUncheckedCreateInput]?: string };

const WORK = {
  kind: "tipo", title: "título", details: "detalhes", description: "descrição", images: "fotos", productId: "item ligado",
} satisfies { [K in keyof Prisma.PortfolioItemUncheckedCreateInput]?: string };

const VEHICLE = {
  images: "fotos", kind: "tipo", brand: "marca", model: "modelo", version: "versão", yearMade: "ano", yearModel: "ano", km: "quilometragem",
  color: "cor", gearbox: "câmbio", fuel: "combustível", price: "preço", payments: "forma de pagamento", paymentNote: "condições",
  acceptsTrade: "troca", tradeNote: "troca", features: "opcionais", description: "descrição", contactName: "vendedor", contactPhone: "vendedor",
} satisfies { [K in keyof Prisma.VehicleUncheckedCreateInput]?: string };

// ligado ou pausado fica de fora: sem mexer na chave, vale o de agora (activeBefore)
const COUPON = {
  code: "código", title: "título", description: "regras", discountType: PRIZE, discountValue: PRIZE, minOrder: "pedido mínimo",
  startsAt: "validade", endsAt: "validade", maxUses: "quantidade", oncePerCustomer: "quem pode usar", firstOrderOnly: "quem pode usar",
} satisfies { [K in keyof Prisma.CouponUncheckedCreateInput]?: string };

const WHAT = {
  product: { fields: PRODUCT, name: "Este item" },
  deal: { fields: DEAL, name: "Esta promoção" },
  work: { fields: WORK, name: "Este trabalho" },
  vehicle: { fields: VEHICLE, name: "Este veículo" },
  coupon: { fields: COUPON, name: "Este cupom" },
} satisfies Record<string, { fields: Fields; name: string }>;
export type OpenedWhat = keyof typeof WHAT;

const sorted = (v: unknown): unknown =>
  v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v;

function code(key: string, value: unknown): string {
  let v = value === Prisma.DbNull ? null : (value ?? null);
  // grupo da loja muda em todos os itens de uma vez, e salvar o item já lê o de agora (finalItemOptions)
  if (key === "options" && Array.isArray(v)) v = v.filter((g) => !(g as { lib?: unknown } | null)?.lib);
  // a ordem das chaves do que vem do banco não é a da tela
  return createHash("sha256").update(JSON.stringify(v, (_, x) => sorted(x))).digest("base64url").slice(0, 12);
}

/** O registro como a tela abriu, para o campo escondido do formulário */
export const openedMark = (what: OpenedWhat, row: Row): string =>
  JSON.stringify(Object.fromEntries(Object.keys(WHAT[what].fields).map((k) => [k, code(k, row[k])])));

/**
 * Por que não dá para salvar por cima: diz o que mudou desde que a tela abriu, ou null quando não há conflito.
 * `now`: o registro relido com a loja travada; `data`: o que vai ser gravado. O que a tela não grava, ou já está
 * igual no banco (tocou em Salvar de novo sem saber que tinha salvo), não conta. Tela sem o campo (aberta antes
 * desta conferência) grava como antes.
 */
export function elsewhereText(what: OpenedWhat, sent: FormDataEntryValue | null, now: Row, data: Row): string | null {
  const opened = readMark(sent);
  if (!opened) return null;
  const { fields, name } = WHAT[what] as { fields: Fields; name: string };
  const changed = Object.keys(fields).filter((k) => {
    if (typeof opened[k] !== "string" || data[k] === undefined) return false;
    const here = code(k, now[k]);
    return here !== opened[k] && here !== code(k, data[k]);
  });
  if (!changed.length) return null;
  const list = [...new Set(changed.map((k) => fields[k]))];
  const said = list.length > 1 ? `${list.slice(0, -1).join(", ")} e ${list[list.length - 1]}` : list[0];
  return `${name} mudou em outro aparelho ou aba depois que você abriu esta tela: ${said}. Nada foi salvo. Copie o que você digitou, recarregue a página e faça a sua mudança de novo.`;
}

function readMark(sent: FormDataEntryValue | null): Row | null {
  if (typeof sent !== "string" || !sent || sent.length > 5_000) return null;
  try {
    const v: unknown = JSON.parse(sent);
    return v && typeof v === "object" ? (v as Row) : null;
  } catch {
    return null;
  }
}

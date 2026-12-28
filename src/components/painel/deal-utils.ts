/** Promoção do dia no painel: leitura do formulário, situação na lista e textos. Puro, para a tela, o servidor e os testes. */
import { z } from "zod";
import { DISCOUNT_TYPES } from "@/lib/constants";
import { addDays, weekdayOf } from "@/lib/calendar-grid";
import { DEAL_QTY_MAX, dealLive, dealSaves, inDeal, nextDealDay, type Deal } from "@/lib/deal";
import { dealToday } from "@/lib/deal-today";
import { MAX_MONEY_CENTS, money, parseMoney } from "@/lib/format";
import { neverOpens, parseHours } from "@/lib/hours";
import { slotDay } from "@/lib/preferred-slot";
import { DEFAULT_ZONE, type StoreZone } from "@/lib/store-zone";
import { imageUrl } from "./schemas";

export const DEAL_TITLE_MAX = 60;
export const DEAL_TEXT_MAX = 200;
/** itens escolhidos um a um; quem quer mais usa a seção ou a loja toda */
export const DEAL_ITEMS_MAX = 300;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Dia que existe no calendário ("2027-02-31" não existe) */
export function realDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const d = new Date(`${day}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day;
}

/** Lista de textos que a tela mandou em JSON; qualquer outra coisa vira lista vazia */
function list(raw: string | undefined): string[] {
  try {
    const v: unknown = JSON.parse(raw || "[]");
    return Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string").map((x) => x.trim()).filter(Boolean))] : [];
  } catch {
    return [];
  }
}

/** Valor digitado → % inteiro ou centavos; NaN = não dá para ler */
export function readDiscount(type: string, text: string | undefined): number {
  if (type !== "PERCENT") return parseMoney(text);
  const digits = String(text ?? "").replace(/[\s%]/g, "");
  return /^\d{1,3}$/.test(digits) ? Number(digits) : Number.NaN;
}

/** Formulário → campos do banco. `today`: o dia de hoje no relógio da loja */
export const dealSchema = (today: string) =>
  z
    .object({
      title: z.string().trim().min(2, "Dê um nome para a promoção.").max(DEAL_TITLE_MAX, `Use no máximo ${DEAL_TITLE_MAX} caracteres.`),
      description: z.string().trim().max(DEAL_TEXT_MAX, `Use no máximo ${DEAL_TEXT_MAX} caracteres.`).default(""),
      imageUrl,
      when: z.enum(["WEEK", "DAY"], { message: "Escolha quando vale." }),
      days: z.string().default(""),
      day: z.string().default(""),
      timed: z.string().optional(),
      from: z.string().default(""),
      to: z.string().default(""),
      scope: z.enum(["ALL", "SECTIONS", "ITEMS"], { message: "Escolha o que participa." }),
      sections: z.string().optional(),
      productIds: z.string().optional(),
      minQty: z.string().default(""),
      each: z.string().optional(),
      discountType: z.enum(["PERCENT", "FIXED"] satisfies (typeof DISCOUNT_TYPES)[number][], { message: "Escolha R$ ou %." }),
      discountValue: z.string().optional(),
    })
    .transform((v, ctx) => {
      const no = (field: string, message: string) => ctx.addIssue({ code: "custom", path: [field], message });
      const week = v.when === "WEEK";
      const days = week ? [...new Set(v.days.split(",").filter((d) => /^[0-6]$/.test(d)).map(Number))].sort((a, b) => a - b) : [];
      if (week && !days.length) no("days", "Escolha pelo menos um dia.");
      if (!week && !realDay(v.day)) no("day", "Escolha o dia da promoção.");
      else if (!week && v.day < today) no("day", "Esse dia já passou.");
      const timed = v.timed === "1";
      if (timed && !(TIME.test(v.from) && TIME.test(v.to))) no("from", "Diga a hora que começa e a que termina.");
      else if (timed && v.from === v.to) no("from", "A hora de começar e a de terminar precisam ser diferentes.");
      const sections = v.scope === "SECTIONS" ? list(v.sections) : [];
      if (v.scope === "SECTIONS" && !sections.length) no("sections", "Escolha pelo menos uma seção.");
      const productIds = v.scope === "ITEMS" ? list(v.productIds) : [];
      if (v.scope === "ITEMS" && !productIds.length) no("productIds", "Escolha pelo menos um item.");
      if (productIds.length > DEAL_ITEMS_MAX) no("productIds", `Escolha até ${DEAL_ITEMS_MAX} itens ou use a seção.`);
      const minQty = /^\d{1,2}$/.test(v.minQty) ? Number(v.minQty) : 0;
      if (minQty < 1 || minQty > DEAL_QTY_MAX) no("minQty", `Use de 1 a ${DEAL_QTY_MAX} itens.`);
      const value = readDiscount(v.discountType, v.discountValue);
      if (v.discountType === "PERCENT" && !(value >= 1 && value <= 100)) no("discountValue", "Informe uma porcentagem de 1 a 100.");
      if (v.discountType === "FIXED" && !(value > 0)) no("discountValue", "Informe o valor do desconto (ex.: 5,00).");
      else if (v.discountType === "FIXED" && value > MAX_MONEY_CENTS) no("discountValue", "Valor alto demais.");
      if (ctx.issues.length) return z.NEVER;
      return {
        title: v.title,
        description: v.description,
        imageUrl: v.imageUrl,
        days,
        startDay: week ? null : v.day,
        endDay: week ? null : v.day,
        from: timed ? v.from : "00:00",
        to: timed ? v.to : "00:00",
        sections,
        productIds,
        minQty,
        // em % não existe "a cada N": a porcentagem já cresce com os itens
        each: v.discountType === "FIXED" && v.each === "1",
        discountType: v.discountType,
        discountValue: value,
      };
    });

/* --------------------------------- situação -------------------------------- */

export type DealPlace = "LIVE" | "NEXT" | "PAUSED" | "OVER";
const NAMES = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

/** Terminou de vez: não vale agora nem volta outro dia */
export const dealOver = (d: Deal, now: Date, tz: StoreZone = DEFAULT_ZONE, hours?: string | null) => nextDealDay(d, now, tz) === null && !dealLive(d, now, tz, hours);

export function dealState(d: Deal, active: boolean, now: Date, tz: StoreZone = DEFAULT_ZONE, hours?: string | null): { key: DealPlace; label: string } {
  if (dealOver(d, now, tz, hours)) return { key: "OVER", label: "Terminou" };
  if (!active) return { key: "PAUSED", label: "Pausada" };
  const timed = d.from !== d.to;
  if (dealLive(d, now, tz, hours)) {
    if (!dealToday(d, { openingHours: hours ?? "", tz }, now)) return { key: "NEXT", label: "Loja fechada agora" };
    return { key: "LIVE", label: timed ? `No ar até ${d.to}` : "No ar hoje" };
  }
  const day = nextDealDay(d, now, tz)!;
  const today = slotDay(now, 0, tz);
  if (day === today) return { key: "NEXT", label: `Hoje às ${d.from}` };
  const when = day === addDays(today, 1) ? "amanhã" : `${NAMES[weekdayOf(day)]} ${day.slice(8, 10)}/${day.slice(5, 7)}`;
  return { key: "NEXT", label: `${d.days.length ? "Volta" : "Começa"} ${when}` };
}

const SAVED = {
  nova: "Promoção no ar! O desconto já entra sozinho na sacola.",
  marcada: "Promoção criada. Ela começa sozinha no dia.",
  criada: "Promoção criada. Ela aparece quando sua loja estiver no ar.",
  editada: "Promoção salva.",
  pausada: "Promoção salva. Ela continua pausada até você ligar.",
  apagada: "Promoção apagada.",
} as const;
export type DealSaved = keyof typeof SAVED;
export const dealSavedText = (key: unknown): string | null => (typeof key === "string" && Object.hasOwn(SAVED, key) ? SAVED[key as DealSaved] : null);

/* ------------------------------ itens e resumo ----------------------------- */

/** Item da loja que o cliente põe na sacola. `price`: o menor preço que ele paga hoje */
export type DealItem = { id: string; name: string; section: string; price: number; /** vendido por peso ou medida: não serve de exemplo de conta */ loose?: boolean };

type Rule = Pick<Deal, "sections" | "productIds">;
export const joining = <T extends DealItem>(d: Rule, items: readonly T[]): T[] => items.filter((i) => inDeal(d, { productId: i.id, section: i.section }));

/** "2x Pizza calabresa: de R$ 90,00 por R$ 85,00", com o item de preço do meio; null = ainda não dá para mostrar */
export function dealExample(d: Deal, items: readonly DealItem[]): string | null {
  const paid = joining(d, items).filter((i) => i.price > 0 && !i.loose).sort((a, b) => a.price - b.price);
  const item = paid[Math.floor(paid.length / 2)];
  if (!item || !(d.discountValue > 0)) return null;
  const full = item.price * d.minQty;
  const saves = dealSaves(d, [{ productId: item.id, section: item.section, qty: d.minQty, lineTotal: full }]);
  return saves > 0 ? `${d.minQty}x ${item.name}: de ${money(full)} por ${money(full - saves)}` : null;
}

/** Desconto que pode ter sido um engano. Só avisa: a loja decide */
export function dealWarning(d: Deal, items: readonly DealItem[]): string | null {
  if (d.discountType === "PERCENT") return d.discountValue >= 100 ? "Com 100%, os itens da promoção saem de graça." : null;
  const cheap = joining(d, items).filter((i) => i.price > 0).sort((a, b) => a.price - b.price)[0];
  return cheap && d.discountValue > cheap.price ? `O desconto é maior que o preço do item mais barato (${cheap.name}, ${money(cheap.price)}).` : null;
}

const CLOSED_ON = ["aos domingos", "às segundas", "às terças", "às quartas", "às quintas", "às sextas", "aos sábados"];

/** Dia escolhido em que a loja não abre: ninguém veria a promoção. `all`: não sobra dia nenhum; null = nada a avisar */
export function dealClosed(d: Pick<Deal, "days" | "startDay" | "endDay">, openingHours: string | null | undefined): { text: string; all: boolean } | null {
  const hours = parseHours(openingHours);
  // sem horário informado não dá para dizer; loja que nunca abre já tem o aviso dela
  if (!Object.keys(hours).length || neverOpens(hours)) return null;
  const shut = (weekday: number) => !hours[String(weekday)]?.length;
  if (!d.days.length) return d.startDay && d.startDay === d.endDay && shut(weekdayOf(d.startDay)) ? { text: "Sua loja não abre nesse dia. A promoção não vai aparecer.", all: true } : null;
  const off = [1, 2, 3, 4, 5, 6, 0].filter((w) => d.days.includes(w) && shut(w));
  if (!off.length) return null;
  const names = off.map((w) => CLOSED_ON[w]);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}` : names[0];
  return { text: `Sua loja não abre ${list}. ${names.length > 1 ? "Nesses dias" : "Nesse dia"} a promoção não aparece.`, all: off.length === d.days.length };
}

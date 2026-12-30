import { money } from "./format";
import { neverOpens, type OpeningHours } from "./hours";

/**
 * "Minha loja" (painel): os assuntos da configuração, um por tela. O endereço guarda qual está
 * aberto (?secao=horarios); sem ele, aparece a lista. Funções puras, usadas também no navegador.
 */
export const STORE_SECTIONS = [
  { id: "sobre", label: "Nome e descrição", hint: "O básico que aparece na busca e na sua página.", group: "pagina" },
  { id: "visual", label: "Logo, capa e cor", hint: "As fotos e a cor da sua marca.", group: "pagina" },
  { id: "contato", label: "Contato e redes sociais", hint: "WhatsApp, telefone, site, Instagram e outras redes.", group: "pagina" },
  { id: "horarios", label: "Horário de funcionamento", hint: "Mostramos “Aberto agora” ou “Abre às…” sozinho para o cliente.", group: "rotina" },
  { id: "entrega", label: "Endereço e entrega", hint: "Onde fica a loja e como o cliente recebe.", group: "rotina" },
  { id: "pagamento", label: "Formas de pagamento", hint: "Na sacola, o cliente só vê as formas marcadas aqui.", group: "rotina" },
  { id: "servico", label: "Agenda e serviço", hint: "Seu ramo e como o cliente marca o horário.", group: "rotina" },
  { id: "tipo", label: "O que você vende", hint: "Serviços, veículos ou produtos sob consulta.", group: "rotina" },
] as const;
export type StoreSection = (typeof STORE_SECTIONS)[number]["id"];

/** links antigos (avisos já enviados, favoritos) */
const OLD: Record<string, StoreSection> = { redes: "contato" };

export function cleanSection(v: unknown): StoreSection | null {
  if (typeof v !== "string") return null;
  const id = Object.hasOwn(OLD, v) ? OLD[v] : v;
  return STORE_SECTIONS.find((s) => s.id === id)?.id ?? null;
}

export const sectionHref = (id: StoreSection) => `/painel/loja?secao=${id}`;

/** em que tela fica cada campo que o servidor pode recusar */
const FIELD_SECTION: Record<string, StoreSection> = {
  name: "sobre", tagline: "sobre", description: "sobre", categoryId: "sobre", extraCategoryId: "sobre", priceLevel: "sobre", tags: "sobre",
  logoUrl: "visual", coverUrl: "visual", brandColor: "visual",
  whatsapp: "contato", phone: "contato", website: "contato", email: "contato", instagram: "contato", facebook: "contato", tiktok: "contato", youtube: "contato",
  openingHours: "horarios", acceptsScheduled: "horarios",
  address: "entrega", neighborhood: "entrega", pickupAvailable: "entrega", deliveryAvailable: "entrega", deliveryFee: "entrega",
  deliveryTimeMin: "entrega", deliveryTimeMax: "entrega", deliveryZones: "entrega", deliveryZonesOnly: "entrega",
  payments: "pagamento", pixKey: "pagamento",
  booking: "servico", serviceAgenda: "servico", serviceKind: "servico", trade: "servico",
  offersServices: "tipo", catalogOnRequest: "tipo", sellsVehicles: "tipo",
};

export const sectionOfField = (field: string): StoreSection | null => {
  const root = field.split(".")[0];
  return Object.hasOwn(FIELD_SECTION, root) ? FIELD_SECTION[root] : null;
};

/** Assuntos com erro, na ordem da lista */
export function sectionsWithError(errors: Record<string, unknown> | undefined): StoreSection[] {
  const found = new Set(Object.keys(errors ?? {}).map(sectionOfField));
  return STORE_SECTIONS.filter((s) => found.has(s.id)).map((s) => s.id);
}

/** Erro ao salvar em outro assunto: qual tela abrir. null = o erro já está na tela aberta (ou não tem tela) */
export function sectionOfErrors(errors: Record<string, unknown> | undefined, open: StoreSection | null): StoreSection | null {
  const list = sectionsWithError(errors);
  return open && list.includes(open) ? null : (list[0] ?? null);
}

const SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
// a semana do comércio começa na segunda
const WEEK = [1, 2, 3, 4, 5, 6, 0];

/** "08:00 às 11:00 e 13:00 às 18:00" */
export const slotText = (slots: [string, string][]) =>
  slots.some(([a, b]) => a === b) ? "24 horas" : slots.map(([a, b]) => `${a} às ${b}`).join(" e ");

/** "Seg a sex, 08:00 às 18:00 · Sáb, 08:00 às 12:00"; null = horário não informado */
export function hoursSummary(hours: OpeningHours): string | null {
  const runs: { from: number; to: number; text: string }[] = [];
  let days = 0;
  WEEK.forEach((d, i) => {
    const slots = hours[String(d)];
    if (!slots?.length) return;
    days++;
    const text = slotText(slots);
    const last = runs[runs.length - 1];
    if (last && last.to === i - 1 && last.text === text) last.to = i;
    else runs.push({ from: i, to: i, text });
  });
  if (!days) return neverOpens(hours) ? "Fechada todos os dias" : null;
  // mais que duas faixas não cabe em uma linha
  if (runs.length > 2) return `Aberta ${days} dias por semana`;
  const name = (i: number, first: boolean) => (first ? SHORT[WEEK[i]] : SHORT[WEEK[i]].toLowerCase());
  return runs
    .map((r) => {
      const n = r.to - r.from + 1;
      const label = n === 7 ? "Todos os dias" : n === 1 ? name(r.from, true) : `${name(r.from, true)} ${n === 2 ? "e" : "a"} ${name(r.to, false)}`;
      return `${label}, ${r.text}`;
    })
    .join(" · ");
}

export type SummaryInput = {
  name: string;
  category: string;
  logo: boolean;
  cover: boolean;
  whatsapp: string;
  /** quantas redes sociais preenchidas */
  socials: number;
  hours: OpeningHours;
  address: string;
  pickup: boolean;
  delivery: boolean;
  /** centavos; null = a combinar */
  fee: number | null;
  /** bairros com taxa própria */
  zones: number;
  /** loja de serviço: "no seu endereço" e "na casa do cliente" */
  atHome: boolean;
  payments: readonly ("PIX" | "CARD" | "CASH")[];
  pixKey: boolean;
  serviceKind: string;
  /** horário marcado (senão, dia e período) */
  booking: boolean;
  services: boolean;
  onRequest: boolean;
  garage: boolean;
};

/** `todo`: falta preencher */
export type SectionSummary = { text: string; todo?: true };

const PAY = { PIX: "Pix", CARD: "cartão", CASH: "dinheiro" } as const;
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const list = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}` : (names[0] ?? ""));

/** O que está valendo em cada assunto, em uma linha: o lojista confere sem abrir */
export function sectionSummaries(s: SummaryInput): Record<StoreSection, SectionSummary> {
  const todo = (text: string): SectionSummary => ({ text, todo: true });
  const ok = (text: string): SectionSummary => ({ text });
  const hours = hoursSummary(s.hours);
  const receive = [s.pickup && (s.atHome ? "no seu endereço" : "retirada"), s.delivery && (s.atHome ? "na casa do cliente" : "entrega")].filter((v): v is string => Boolean(v));
  const fee = !s.delivery ? "" : ` (${s.zones > 0 ? "taxa por bairro" : s.fee == null ? "taxa a combinar" : s.fee === 0 ? "grátis" : money(s.fee)})`;
  const kinds = [s.services && "Serviços", s.garage && "Veículos", s.onRequest && "Produtos sob consulta"].filter((v): v is string => Boolean(v));
  return {
    sobre: ok([s.name.trim(), s.category].filter(Boolean).join(" · ")),
    visual: s.logo && s.cover ? ok("Logo e capa prontos") : todo(s.logo ? "Falta a capa" : s.cover ? "Falta o logo" : "Falta o logo e a capa"),
    contato: !s.whatsapp.trim() ? todo("Falta o WhatsApp") : ok(s.socials ? `${s.whatsapp} · ${s.socials} ${s.socials === 1 ? "rede social" : "redes sociais"}` : s.whatsapp),
    horarios: hours ? ok(hours) : todo("Diga quando a loja abre"),
    entrega: !receive.length ? todo("Diga como o cliente recebe") : !s.address.trim() ? todo("Falta o endereço") : ok(`${upper(list(receive))}${fee}`),
    pagamento: s.payments.length ? ok(`${upper(list(s.payments.map((p) => PAY[p])))}${s.pixKey && s.payments.includes("PIX") ? " · Pix pelo app ligado" : ""}`) : todo("Marque pelo menos uma"),
    servico: ok(`${s.serviceKind} · ${s.booking ? "horário marcado" : "dia e período"}`),
    tipo: ok(kinds.length ? kinds.join(" · ") : "Produtos com preço"),
  };
}

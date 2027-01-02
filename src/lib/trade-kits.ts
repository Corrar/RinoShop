/**
 * Painel conforme a profissão: um lugar só decide a barra do celular, os nomes, os atalhos do Início,
 * o botão Criar, os primeiros passos e o que fica guardado no menu. Puro, sem servidor.
 *
 * Uma profissão que só muda nomes e ordem é um objeto aqui. Ela só ganha tela própria quando tem ficha (`people`).
 */
import type { ServiceKind } from "./service-kinds";
import { normalize } from "./utils";
import { storeKindOf } from "./verticals";

/* ------------------------------ profissão ------------------------------ */

/** As quatro da pergunta. A chave é a gravada em Store.trade, que também guarda as outras de trade-packs. Nunca o texto da tela: o nome pode mudar, a chave não */
export type Trade = "nutri" | "psico" | "fisio" | "dentist";

export const TRADES: readonly { id: Trade; label: string; serviceKind: ServiceKind; re: RegExp }[] = [
  { id: "nutri", label: "Nutricionista", serviceKind: "health", re: /\b(nutricionistas?|nutricao|nutrolog[oa]s?|nutri)\b/ },
  { id: "psico", label: "Psicóloga(o)", serviceKind: "health", re: /\b((neuro)?psicolog[oa]s?|(neuro)?psicologia|psicoterapeutas?|psicoterapia|psicanalis\w*)\b/ },
  { id: "fisio", label: "Fisioterapeuta", serviceKind: "health", re: /\b(fisioterapeutas?|fisioterapia|fisio)\b/ },
  { id: "dentist", label: "Dentista", serviceKind: "health", re: /\b(dentistas?|odontolog\w*|odontopediatr\w*|odonto|ortodont\w*)\b/ },
];
const BY_ID = new Map<string, (typeof TRADES)[number]>(TRADES.map((t) => [t.id, t]));

/** gravado quando a pessoa diz "Outra": aí o nome da loja não decide mais */
export const NO_TRADE = "other";
export const cleanTrade = (v: unknown): Trade | null => (typeof v === "string" && BY_ID.has(v) ? (v as Trade) : null);
export const tradeInfo = (t: Trade) => BY_ID.get(t)!;

/** "para" logo antes da profissão: fala com ela, não é ela. "Para adultos" e "para sua casa" não entram */
export const AIMED = "\\b(para|pra|pros?|pras?) ((o|a|os|as|e|de|do|da|que|quem|voce|seu|sua|seus|suas|todo|toda|todos|todas|profissional|profissionais|clinicas?|consultorios?|salao|saloes|estudios?|oficinas?) )*";
const FOR_HEALTH = new RegExp(`${AIMED}(nutri|(neuro)?psic|fisio|fono|terap|dentist|odont|ortodont|podolog|medic|clinica)`);
/** vende para a área, cuida de bicho ou é outra coisa: não atende paciente */
const OTHER_THING = /\b(animal|animais|pet|veterinari\w*|estetic\w*|materia(l|is)|equipamentos?|produtos?|suplementos?|uniformes?|jalecos?|loja|vendas?|cursos?|escola|software|sistemas?|contab\w*|advoca\w*|advogad\w*|marketing|seguros?|transportes?)\b/;
export const notHealth = (t: string): boolean => FOR_HEALTH.test(t) || OTHER_THING.test(t);
/** comércio, academia, clínica de tudo e comida que usam a palavra sem ser a profissional */
const NOT_PRO = /\b(academia|personal|crossfit|whey|creatina|exames?|laboratorio\w*|naturais|natural|farmacia|drogaria|mercado|emporio|marmit\w*|sucos?|lanches?|restaurante|refeic\w*|delivery|hospital|policlinica)\b/;
/** A profissão que o texto diz. Duas profissões (clínica) ou quem vende para a área: null */
export function tradeFromText(text: string): Trade | null {
  const t = normalize(text).replace(/-/g, " ");
  if (notHealth(t) || NOT_PRO.test(t)) return null;
  const found = TRADES.filter((x) => x.re.test(t));
  return found.length === 1 ? found[0].id : null;
}

export type KitStore = {
  trade?: string | null;
  name?: string | null;
  categoryOther?: string | null;
  serviceKind?: string | null;
  categorySlug?: string | null;
  offersServices?: boolean | null;
  sellsVehicles?: boolean | null;
  /** a loja trabalha com horário marcado (parseBooking(store.booking).mode === "TIME") */
  timed?: boolean;
  /** já guarda fichas: a área continua mesmo que a profissão mude */
  clientsTermsAt?: Date | null;
};

/** A gravada vale sempre, até a "nenhuma destas" e a que não é uma das quatro (barbeiro). Sem ela, o que o nome ou o ramo escrito dizem, só em quem atende em Saúde ou Serviços */
export function tradeOf(s: KitStore): Trade | null {
  if (s.trade) return cleanTrade(s.trade);
  if (!["saude", "servicos"].includes(s.categorySlug ?? "") && s.serviceKind !== "health") return null;
  return tradeFromText(`${s.name ?? ""} . ${s.categoryOther ?? ""}`);
}

/* ------------------------------ kits ------------------------------ */

export type KitId = "standard" | "food" | "fashion" | "garage" | "booking" | "quote" | "nutri";
/** Atalho do Início; a tela dá o ícone e a legenda */
export type ShortcutKey = "hours" | "agenda" | "delivery" | "coupons" | "loyalty" | "share" | "ads" | "deal" | "printer" | "quotes" | "works" | "clients" | "back" | "services" | "team";
/** customers: a área Clientes, que entra por client-card.ts */
export type TabKey = "orders" | "agenda" | "items" | "vehicles" | "clients" | "customers";
/** Itens de propaganda que somem do painel enquanto estiverem desligados. Ligados, continuam à vista para poder desligar */
export type QuietKey = "coupons" | "deal" | "loyalty" | "ads" | "referral";

export type TradeKit = {
  id: KitId;
  /** barra do celular, entre Início e Mais (o Criar fica no meio) */
  tabs: readonly [TabKey, TabKey];
  /** nome da área com o que a loja vende */
  items: "Produtos" | "Cardápio" | "Peças" | "Serviços";
  shortcuts: readonly ShortcutKey[];
  quiet: readonly QuietKey[];
  /** quem a loja atende, quando ela tem ficha de cada um */
  people: { one: string; many: string } | null;
};

const PEOPLE = { nutri: { one: "Paciente", many: "Pacientes" } } as const;

export const KITS: Record<KitId, TradeKit> = {
  standard: { id: "standard", tabs: ["orders", "items"], items: "Produtos", shortcuts: ["hours", "delivery", "coupons", "loyalty", "share", "ads"], quiet: [], people: null },
  food: { id: "food", tabs: ["orders", "items"], items: "Cardápio", shortcuts: ["hours", "delivery", "deal", "coupons", "printer", "share"], quiet: [], people: null },
  fashion: { id: "fashion", tabs: ["orders", "items"], items: "Peças", shortcuts: ["hours", "delivery", "deal", "coupons", "loyalty", "share"], quiet: [], people: null },
  garage: { id: "garage", tabs: ["orders", "vehicles"], items: "Produtos", shortcuts: ["hours", "delivery", "coupons", "loyalty", "share", "ads"], quiet: [], people: null },
  booking: { id: "booking", tabs: ["agenda", "orders"], items: "Serviços", shortcuts: ["hours", "services", "works", "loyalty", "coupons", "share"], quiet: [], people: null },
  quote: { id: "quote", tabs: ["orders", "items"], items: "Serviços", shortcuts: ["quotes", "works", "hours", "coupons", "share", "ads"], quiet: [], people: null },
  // o código de ética da profissão não aceita desconto nem brinde como propaganda
  nutri: { id: "nutri", tabs: ["agenda", "clients"], items: "Serviços", shortcuts: ["clients", "back", "hours", "services", "share", "team"], quiet: ["coupons", "deal", "loyalty", "ads", "referral"], people: PEOPLE.nutri },
};

/** Sempre devolve um kit; loja sem nada de especial fica com o painel de sempre */
export function kitOf(s: KitStore): TradeKit {
  const kit = baseKit(s);
  return kit.people || !s.clientsTermsAt ? kit : { ...kit, people: PEOPLE.nutri };
}

function baseKit(s: KitStore): TradeKit {
  if (tradeOf(s) === "nutri") return KITS.nutri;
  if (s.sellsVehicles) return KITS.garage;
  const kind = storeKindOf(s);
  if (kind === "food") return KITS.food;
  if (kind === "fashion") return KITS.fashion;
  // quem deixou de prestar serviço guarda o horário marcado, mas o cliente já não marca: painel de loja
  if (kind !== "service") return KITS.standard;
  return s.timed ? KITS.booking : KITS.quote;
}

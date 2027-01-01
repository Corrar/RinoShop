import { parseBooking } from "./booking";
import type { CameWord } from "./clients/light-rules";
import { discreetStore } from "./discreet-store";
import { wordsOf } from "./home/words";
import { keepsSecret, livesByHour } from "./home-kit";
import { TAB_HREF, type PanelStore } from "./painel-kit";
import { kitOf, type KitStore, type TradeKit } from "./trade-kits";
import { cleanTradeKey, packOf, SWEETS_TRADE, tradeFits, type PackId, type TradePack } from "./trade-packs";
import { normalize } from "./utils";
import { storeKindOf } from "./verticals";

/** Área Clientes: quem tem e o que cada profissão anota de cada pessoa. Puro, sem servidor. */

/** `key` é a gravada na ficha: o nome na tela pode mudar, a chave não */
export type CardField = { key: string; label: string; placeholder?: string };
export type ClientCard = {
  /** no máximo quatro, todos opcionais */
  fields: readonly CardField[];
  /** a observação livre */
  note: boolean;
  /** mostra o que a pessoa já fez */
  services: boolean;
};

const ALLERGY: CardField = { key: "allergy", label: "Alergia" };
const ADDRESS: CardField = { key: "address", label: "Endereço do serviço" };
const HOUSE: readonly CardField[] = [ADDRESS, { key: "equipment", label: "Equipamento", placeholder: "Marca e modelo" }];
const CAR: readonly CardField[] = [
  { key: "vehicle", label: "Veículo", placeholder: "Modelo e ano" },
  { key: "plate", label: "Placa" },
  { key: "km", label: "Km" },
];
const EVENT: readonly CardField[] = [
  { key: "date", label: "Data" },
  { key: "place", label: "Local" },
];
const PET: readonly CardField[] = [
  { key: "pet", label: "Nome do pet" },
  { key: "breed", label: "Raça" },
  { key: "size", label: "Porte", placeholder: "Pequeno, médio, grande" },
  { key: "care", label: "Cuidado", placeholder: "Ex.: tem medo do secador" },
];
const LOOK: readonly CardField[] = [{ key: "shape", label: "Modelo" }, { key: "color", label: "Henna ou cor" }, ALLERGY];
const SWEETS: readonly CardField[] = [
  { key: "dates", label: "Datas", placeholder: "Ex.: aniversário da filha, 12/05" },
  { key: "likes", label: "Preferências" },
  ALLERGY,
];

const BY_TRADE: Partial<Record<PackId, readonly CardField[]>> = {
  barbeiro: [
    { key: "cut", label: "Corte", placeholder: "Ex.: degradê baixo" },
    { key: "clipper", label: "Máquina", placeholder: "Ex.: 2 do lado" },
    { key: "beard", label: "Barba" },
  ],
  cabelo: [{ key: "color", label: "Cor ou fórmula" }, { key: "chemistry", label: "Química" }, ALLERGY],
  unhas: [{ key: "shape", label: "Formato" }, { key: "color", label: "Cor" }, ALLERGY],
  cilios: LOOK,
  sobrancelhas: LOOK,
  "banho-tosa": PET,
  adestrador: PET,
  "lava-jato": CAR,
  mecanico: CAR,
  borracharia: CAR,
  personal: [
    { key: "goal", label: "Objetivo" },
    { key: "limit", label: "Limitação" },
  ],
  fotografo: EVENT,
  som: EVENT,
  "decoracao-festa": EVENT,
  cerimonial: EVENT,
};
/** sem profissão reconhecida, o ramo escolhido ainda diz */
const BY_KIND: Partial<Record<string, readonly CardField[]>> = { pet: PET, auto: CAR, photo: EVENT, install: HOUSE };
/** cuidam da casa da pessoa, sem aparelho para anotar */
const AT_HOME: ReadonlySet<PackId> = new Set<PackId>(["jardineiro", "piscineiro", "montador", "dedetizacao", "diarista"]);

type Store = PanelStore & { tagline?: string | null; description?: string | null; extraCategory?: { slug: string } | null };
const about = (s: Store) => ({ ...s, categorySlug: s.category.slug });

/** Nome de quem faz doce por encomenda. Padaria e açaí que também têm doce continuam no balcão */
const SWEETS_NAME = /\b(confeit\w*|docerias?|bolos?|boleir[oa]s?|docinhos|brigadeir\w*)\b/;
export function makesSweets(s: Store): boolean {
  if (storeKindOf(about(s)) === "service") return false;
  const fits = tradeFits(SWEETS_TRADE, [s.category.slug]);
  return fits && (cleanTradeKey(s.trade) ? s.trade === SWEETS_TRADE : SWEETS_NAME.test(normalize(s.name ?? "")));
}

/**
 * Tem a área Clientes? Quem presta serviço, quem marca hora e a confeitaria. Quem usa fichas de pacientes, não: a
 * lista dela é a de Pacientes, mesmo com o cofre desligado.
 */
export function hasCustomers(s: Store): boolean {
  const kit = kitOf({ ...about(s), timed: parseBooking(s.booking).mode === "TIME" } satisfies KitStore);
  if (kit.people) return false;
  return kit.id === "booking" || storeKindOf(about(s)) === "service" || packOf(about(s)) !== null || makesSweets(s);
}

/** Vive da agenda: a segunda aba da barra do celular é Clientes. Pedido novo continua avisando no Início e no ponto do Mais */
export function customersTab(s: Store): boolean {
  if (!hasCustomers(s) || storeKindOf(about(s)) !== "service") return false;
  const pack = packOf(about(s));
  return pack ? livesByHour(pack) : parseBooking(s.booking).mode === "TIME";
}

/** Endereços da barra do celular, entre Início e Mais */
export const barOf = (s: Store, kit: Pick<TradeKit, "tabs">): string[] => (customersTab(s) ? [TAB_HREF[kit.tabs[0]], TAB_HREF.customers] : kit.tabs.map((t) => TAB_HREF[t]));

/** A palavra da área no menu, na barra e nos títulos: saúde tem pacientes, como o Início já diz. O endereço não muda */
export function peopleOf(s: Store): { one: "Paciente" | "Cliente"; many: "Pacientes" | "Clientes" } {
  const pack = packOf(about(s));
  const health = s.category.slug === "saude" || (!pack && s.serviceKind === "health");
  return (wordsOf(pack)?.who?.[0] ?? (health ? "Paciente" : null)) === "Paciente" ? { one: "Paciente", many: "Pacientes" } : { one: "Cliente", many: "Clientes" };
}

/** O verbo da última vez, na lista e na ficha */
export function cameOf(s: Store): CameWord {
  const pack = packOf(about(s));
  if (makesSweets(s)) return "Pediu";
  return (pack && AT_HOME.has(pack.id)) || ["install", "project", "photo"].includes(pack?.kind ?? s.serviceKind ?? "") ? "Atendi" : "Veio";
}

const NOTHING: ClientCard = { fields: [], note: false, services: false };

/**
 * O que se anota de cada pessoa nesta loja. Saúde e advocacia: nada, e nem o nome do serviço aparece. O que se escreve
 * ali segue regra do conselho; o veterinário também tem a dele, mas o serviço não é segredo.
 */
export function cardOf(s: Store): ClientCard {
  const pack = packOf(about(s));
  if (keepsSecret({ discreet: discreetStore(s), pack })) return NOTHING;
  if (pack?.id === "veterinaria") return { ...NOTHING, services: true };
  return { fields: makesSweets(s) ? SWEETS : fieldsOf(pack, s.serviceKind), note: true, services: true };
}

function fieldsOf(pack: TradePack | null, kind: string | null | undefined): readonly CardField[] {
  if (!pack) return BY_KIND[kind ?? ""] ?? [];
  return BY_TRADE[pack.id] ?? (pack.kind === "install" ? HOUSE : AT_HOME.has(pack.id) ? [ADDRESS] : []);
}

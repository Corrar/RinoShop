import { parseBooking } from "./booking";
import { hasCustomers, makesSweets, peopleOf } from "./client-card";
import { livesByHour } from "./home-kit";
import { hiddenAreas, isShown, type PanelStore } from "./painel-kit";
import { defaultServiceKind, type ServiceKind } from "./service-kinds";
import type { TradeKit } from "./trade-kits";
import { packOf, type PackId, type TradePack } from "./trade-packs";
import { SERVICE_CATEGORY_SLUGS, storeKindOf } from "./verticals";

/**
 * O menu do painel e o botão Criar conforme a profissão: um lugar só decide o que vai na grade do alto, o que vira
 * linha e o que espera em "Ver tudo". Puro, sem servidor; quem desenha é o AppShell.
 */

export type AreaKey =
  | "orders" | "agenda" | "clients" | "customers" | "vehicles" | "items"
  | "cash" | "performance" | "reviews"
  | "share" | "instagram" | "coupons" | "deal" | "loyalty" | "ads"
  | "store" | "works" | "team" | "whatsapp" | "printer" | "couriers" | "assistant" | "plan";

/** O que a loja tem ligado, no ar ou pedindo atenção. Números, para a linha dizer "1 ativo" */
export type MenuUse = {
  /** `coupons`: todos os que a loja ainda tem; `liveCoupons`: os que o cliente já pode usar */
  coupons?: number; liveCoupons?: number; deals?: number; ads?: number; pendingAds?: number;
  loyalty?: boolean; referral?: boolean; works?: boolean; couriers?: boolean;
  /** ficha curta guardada: a área Clientes continua à mão depois que a loja muda de profissão */
  cards?: boolean;
  newOrders?: number; unanswered?: number; doors?: number;
};
export type MenuItem = { key: AreaKey; href: string; label: string; /** o que tem ali: dica no computador */ hint: string; /** estado curto, à direita */ note?: string; /** pede atenção */ badge?: number };
export type MenuAbout = {
  store: PanelStore;
  kit: TradeKit;
  /** endereços da barra do celular, sem o Início (barOf) */
  bar: readonly string[];
  use: MenuUse;
  /** app Android: nada de compra */
  inApp: boolean;
  /** a rede de motoboys chega nesta loja */
  couriers: boolean;
  whatsapp: boolean;
};

const HREF: Record<AreaKey, string> = {
  orders: "/painel/pedidos", agenda: "/painel/agenda", clients: "/painel/pacientes", customers: "/painel/clientes", vehicles: "/painel/veiculos", items: "/painel/produtos",
  cash: "/painel/caixa", performance: "/painel/desempenho", reviews: "/painel/avaliacoes",
  share: "/painel/divulgar", instagram: "/painel/instagram", coupons: "/painel/cupons", deal: "/painel/promocoes", loyalty: "/painel/fidelidade", ads: "/painel/destaques",
  store: "/painel/loja", works: "/painel/trabalhos", team: "/painel/equipe", whatsapp: "/painel/whatsapp", printer: "/painel/impressora", couriers: "/painel/motoboys", assistant: "/painel/assistente", plan: "/painel/plano",
};

/* ------------------------------ tipo de trabalho ------------------------------ */

type Style = "kitchen" | "sweets" | "fashion" | "garage" | "shop" | "care" | "chair" | "pets" | "pupils" | "cars" | "homes" | "show" | "desk";

const BY_ID: Partial<Record<PackId, Style>> = {
  personal: "pupils", aulas: "pupils", idiomas: "pupils",
  contador: "desk", advogado: "desk", despachante: "desk",
  som: "show", "decoracao-festa": "show", cerimonial: "show", design: "show", corretor: "show", tatuagem: "show",
};
const BY_KIND: Record<ServiceKind, Style> = { health: "care", beauty: "chair", pet: "pets", auto: "cars", install: "homes", project: "show", photo: "show", other: "homes" };
const BY_KIT: Partial<Record<TradeKit["id"], Style>> = { nutri: "care", garage: "garage", fashion: "fashion" };

function styleOf(s: PanelStore, kit: TradeKit, pack: TradePack | null): Style {
  if (BY_KIT[kit.id]) return BY_KIT[kit.id]!;
  if (kit.id === "food") return makesSweets(s) ? "sweets" : "kitchen";
  if (pack) return BY_ID[pack.id] ?? BY_KIND[pack.kind];
  const slug = s.category.slug;
  if (storeKindOf({ ...s, categorySlug: slug }) !== "service" && kit.id !== "booking") return "shop";
  return slug === "saude" ? "care" : BY_KIND[(s.serviceKind as ServiceKind | null) ?? defaultServiceKind(slug)] ?? "homes";
}

/** A grade do alto, na ordem de uso: entram as seis primeiras que a loja tem e que não estão na barra */
const FRONT: Record<Style, readonly AreaKey[]> = {
  kitchen: ["deal", "couriers", "printer", "coupons", "loyalty", "share", "reviews", "store"],
  sweets: ["customers", "works", "share", "coupons", "instagram", "printer"],
  fashion: ["instagram", "coupons", "deal", "loyalty", "share", "couriers", "works", "reviews"],
  garage: ["items", "share", "instagram", "works", "reviews", "store"],
  shop: ["deal", "coupons", "loyalty", "couriers", "share", "printer", "instagram", "reviews"],
  care: ["orders", "items", "customers", "share", "store", "team", "reviews", "instagram"],
  chair: ["orders", "agenda", "items", "customers", "works", "loyalty", "share", "coupons", "instagram"],
  pets: ["orders", "agenda", "items", "customers", "loyalty", "works", "share", "reviews", "store", "team"],
  pupils: ["orders", "agenda", "customers", "items", "share", "reviews", "instagram", "store"],
  cars: ["customers", "agenda", "orders", "items", "works", "reviews", "share", "coupons", "store"],
  homes: ["customers", "works", "agenda", "orders", "items", "share", "reviews", "store", "instagram"],
  show: ["customers", "works", "agenda", "orders", "items", "instagram", "share", "reviews", "store"],
  desk: ["customers", "agenda", "orders", "items", "share", "store", "team", "reviews", "instagram"],
};
/** Quem não vende para entregar não usa impressora de pedido nem motoboy; brinde e desconto não fecham obra nem ensaio */
const REST: Record<Style, readonly AreaKey[]> = {
  kitchen: ["works"],
  sweets: [],
  fashion: [],
  garage: ["printer", "couriers", "coupons", "deal", "loyalty"],
  shop: ["works"],
  care: ["printer", "couriers", "works", "coupons", "deal", "loyalty", "ads"],
  chair: ["printer", "couriers"],
  pets: ["printer", "couriers"],
  pupils: ["printer", "couriers", "works", "deal"],
  cars: ["printer", "couriers", "deal", "loyalty"],
  homes: ["printer", "couriers", "deal", "loyalty"],
  show: ["printer", "couriers", "deal", "loyalty"],
  desk: ["printer", "couriers", "deal", "loyalty", "works"],
};
const GROUPS: readonly { title?: string; areas: readonly AreaKey[] }[] = [
  { areas: ["orders", "agenda", "clients", "customers", "vehicles", "items"] },
  { title: "Acompanhar", areas: ["cash", "performance", "reviews"] },
  { title: "Atrair clientes", areas: ["share", "instagram", "coupons", "deal", "loyalty", "ads"] },
  { title: "Loja", areas: ["store", "works", "whatsapp", "printer", "couriers", "team", "assistant", "plan"] },
];
const FRONT_SIZE = 6;

/* ------------------------------ menu ------------------------------ */

const count = (n: number | undefined, one: string, many: string) => (n ? `${n} ${n === 1 ? one : many}` : undefined);

export function menuOf(a: MenuAbout): { /** as abas da barra do celular, entre Início e Mais */ bar: MenuItem[]; /** a grade do alto */ front: MenuItem[]; groups: { title?: string; items: MenuItem[] }[]; /** "Ver tudo" */ rest: MenuItem[] } {
  const { store, kit, use } = a;
  const at = read(a);
  const { pack, style, timed } = at;
  const hidden = hiddenOf(a);
  const service = storeKindOf({ ...store, categorySlug: store.category.slug }) === "service";

  const say: Record<AreaKey, Omit<MenuItem, "key" | "href">> = {
    orders: { label: "Pedidos", hint: "Pedidos do app e orçamentos", badge: use.newOrders },
    agenda: { label: "Agenda", hint: "Quem vem hoje e os seus horários" },
    clients: { label: kit.people?.many ?? "Pacientes", hint: "Fichas, avaliações e planos" },
    // quem passou a usar fichas de pacientes: as duas listas não se misturam, então não levam o mesmo nome
    customers: kit.people ? { label: "Fichas antigas", hint: "O que você anotou antes" } : { label: peopleOf(store).many, hint: "Quem já veio e quando volta" },
    vehicles: { label: "Veículos", hint: "Carros, motos e caminhões à venda" },
    items: { label: kit.items, hint: kit.items === "Serviços" ? "O que você faz, com preço e tempo" : "O que você vende, com fotos e preços" },
    cash: { label: "Caixa", hint: "O que entrou, saiu e sobrou" },
    performance: { label: "Desempenho", hint: "Visitas, contatos e de onde vêm" },
    reviews: { label: "Avaliações", hint: "O que os clientes dizem", badge: use.unanswered },
    share: { label: "Divulgar", hint: "QR code, imagem para status e link" },
    instagram: { label: "Instagram", hint: "Seus posts na página da loja" },
    coupons: { label: "Cupons", hint: "Descontos para trazer clientes", note: count(use.liveCoupons, "ativo", "ativos") },
    deal: { label: "Promoção", hint: "Desconto do dia, que entra sozinho na sacola", note: count(use.deals, "ativa", "ativas") },
    loyalty: { label: "Fidelidade", hint: "Selos que fazem o cliente voltar", note: use.loyalty ? "Ligada" : "Desligada" },
    ads: { label: "Destaques", hint: use.pendingAds ? `${use.pendingAds} esperando pagamento` : "Apareça primeiro no app", note: count(use.ads, "no ar", "no ar"), badge: use.pendingAds },
    store: { label: "Minha loja", hint: "Dados, horários, entrega e pagamento" },
    works: service ? { label: "Trabalhos", hint: "Fotos do que você já fez" } : { label: "Galeria", hint: "Fotos do ambiente e do dia a dia" },
    team: { label: "Equipe", hint: "Acesso para atendente e entregador" },
    whatsapp: { label: "WhatsApp", hint: "Respostas e avisos automáticos" },
    printer: { label: "Impressora", hint: "Pedido impresso sozinho, do seu jeito" },
    couriers: { label: "Motoboys", hint: use.doors ? `${use.doors} esperando na porta` : "Chamar, combinar e acertar", badge: use.doors },
    assistant: { label: "Assistente", hint: "Conte o que você faz e eu monto com você" },
    plan: { label: "Plano", hint: "Seu plano e quanto já usou" },
  };

  // a loja tem a área, e a regra da profissão deixa mostrar
  const open: Partial<Record<AreaKey, boolean>> = { agenda: at.agenda, clients: Boolean(kit.people), customers: at.customers, vehicles: Boolean(store.sellsVehicles), whatsapp: a.whatsapp, couriers: a.couriers, ads: !a.inApp };
  const shows = (k: AreaKey) => open[k] !== false && !a.bar.includes(HREF[k]) && isShown(HREF[k], hidden);

  // ligado, com dados ou pedindo atenção: fica à vista para a pessoa poder mexer
  const used: Partial<Record<AreaKey, boolean>> = { coupons: Boolean(use.coupons || use.referral), deal: Boolean(use.deals), loyalty: use.loyalty, ads: Boolean(use.ads || use.pendingAds), works: use.works, couriers: Boolean(use.couriers || use.doors) };
  // pet shop ou oficina sem profissão no nome também vende e entrega
  const delivers = !pack && !SERVICE_CATEGORY_SLUGS.has(store.category.slug) && style !== "garage";
  const later = new Set<AreaKey>(REST[style].filter((k) => !(delivers && (k === "printer" || k === "couriers"))));
  if (pack?.careful.noResults) later.add("works");
  // a agenda desligada só convida a ligar: à vista apenas em quem vive dela
  if (!timed && !kit.people && !livesByHour(pack)) later.add("agenda");
  const waits = (k: AreaKey) => later.has(k) && !used[k];

  const item = (k: AreaKey): MenuItem => ({ key: k, href: HREF[k], ...say[k], badge: say[k].badge || undefined });
  const off = (k: AreaKey) => (k === "agenda" && !timed && !kit.people) || (k === "customers" && Boolean(kit.people));
  const front = (["clients", ...FRONT[style]] as const).filter((k) => shows(k) && !later.has(k) && !off(k)).slice(0, FRONT_SIZE);
  const left = (k: AreaKey) => shows(k) && !front.includes(k);
  const kept = GROUPS.flatMap((g) => g.areas).filter((k) => left(k) && waits(k));
  // gaveta com um item só é um toque a mais: ele fica no grupo dele
  const drawer = kept.length > 1;
  const keyOf = new Map((Object.keys(HREF) as AreaKey[]).map((k) => [HREF[k], k]));
  return {
    bar: a.bar.flatMap((h) => keyOf.get(h) ?? []).map(item),
    front: front.map(item),
    // paciente não se "atrai"
    groups: GROUPS.map((g) => ({ title: style === "care" && g.title === "Atrair clientes" ? "Divulgação" : g.title, items: g.areas.filter((k) => left(k) && !(drawer && waits(k))).map(item) })).filter((g) => g.items.length > 0),
    rest: drawer ? kept.map(item) : [],
  };
}

function read({ store, kit, use }: Pick<MenuAbout, "store" | "kit" | "use">) {
  const timed = parseBooking(store.booking).mode === "TIME";
  const pack = packOf({ ...store, categorySlug: store.category.slug, timed });
  const service = storeKindOf({ ...store, categorySlug: store.category.slug }) === "service";
  // quem já marca hora ou tem fichas tem Agenda mesmo que o ramo não seja de serviço
  return { timed, pack, style: styleOf(store, kit, pack), customers: hasCustomers(store) || Boolean(use.cards), agenda: service || timed || Boolean(kit.people) || kit.tabs.includes("agenda") };
}

const hiddenOf = ({ kit, use }: Pick<MenuAbout, "kit" | "use">) =>
  hiddenAreas(kit, { coupons: Boolean(use.coupons), deal: Boolean(use.deals), ads: Boolean(use.ads || use.pendingAds), loyalty: use.loyalty, referral: use.referral, works: use.works, couriers: use.couriers });

/* ------------------------------ Criar ------------------------------ */

type ActionKey = "book" | "person" | "item" | "vehicle" | "cash" | "work" | "deal" | "coupon" | "share";
export type CreateAction = { key: ActionKey; href: string; label: string };

/** Da mais usada para a menos usada; valem as cinco primeiras que a loja pode abrir */
const CREATE: Record<Style, readonly ActionKey[]> = {
  kitchen: ["item", "cash", "deal", "coupon", "share"],
  sweets: ["item", "cash", "person", "work", "share"],
  fashion: ["item", "cash", "deal", "coupon", "share"],
  garage: ["vehicle", "cash", "item", "share"],
  shop: ["item", "cash", "deal", "coupon", "share"],
  care: ["book", "person", "cash", "item", "share"],
  chair: ["book", "person", "cash", "work", "item"],
  pets: ["book", "person", "cash", "item", "work"],
  pupils: ["book", "person", "cash", "item", "share"],
  cars: ["book", "person", "cash", "item", "work"],
  homes: ["book", "person", "cash", "work", "item"],
  show: ["book", "person", "cash", "work", "item"],
  desk: ["book", "person", "cash", "item", "share"],
};
const NEW_ITEM: Record<TradeKit["items"], { href: string; label: string }> = {
  Produtos: { href: "/painel/produtos/novo", label: "Novo produto" },
  Cardápio: { href: "/painel/produtos/novo", label: "Novo produto" },
  Serviços: { href: "/painel/produtos/novo", label: "Novo serviço" },
  Peças: { href: "/painel/produtos/pecas", label: "Novas peças" },
};

/** Botão central "Criar" da barra do celular. Sem destaque: é compra, e no app Android ela não pode aparecer */
export function createActions(a: Pick<MenuAbout, "store" | "kit" | "use">): CreateAction[] {
  const { timed, pack, style, customers } = read(a);
  const { kit } = a;
  const people = kit.people ?? peopleOf(a.store);
  const all: Record<ActionKey, { href: string; label: string } | null> = {
    book: timed || kit.people ? { href: "/painel/agenda?novo=1", label: style === "care" ? "Marcar consulta" : style === "pupils" ? "Marcar aula" : "Marcar horário" } : null,
    person: kit.people || customers ? { href: kit.people ? "/painel/pacientes/novo" : "/painel/clientes/novo", label: `Novo ${people.one.toLowerCase()}` } : null,
    item: NEW_ITEM[kit.items],
    vehicle: { href: "/painel/veiculos/novo", label: "Novo veículo" },
    cash: { href: "/painel/caixa?novo=1", label: "Anotar no caixa" },
    work: pack?.careful.noResults ? null : { href: "/painel/trabalhos/novo", label: "Foto de trabalho" },
    deal: { href: "/painel/promocoes/novo", label: "Promoção do dia" },
    coupon: { href: "/painel/cupons/novo", label: "Novo cupom" },
    share: { href: "/painel/divulgar", label: "Divulgar" },
  };
  const hidden = hiddenOf(a);
  return [...CREATE[style], "share" as const]
    .filter((k, i, list) => list.indexOf(k) === i)
    .flatMap((key) => (all[key] && isShown(all[key].href, hidden) ? [{ key, ...all[key] }] : []))
    .slice(0, 5);
}

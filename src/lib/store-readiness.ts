import { parseHours } from "./hours";
import { date } from "./format";
import { PRO_WORDS } from "./home/words";
import { KITS, type TradeKit } from "./trade-kits";
import type { TradePack } from "./trade-packs";
import { SERVICE_CATEGORY_SLUGS, storeKindOf } from "./verticals";

/**
 * "Sua loja pronta para vender": os passos que levam a loja ao primeiro pedido. O painel
 * mostra ao lojista o que falta; o admin usa a mesma conta para achar lojas paradas.
 * Função pura: quem chama conta produtos, fotos, cupons e divulgação no banco.
 */
export type ChecklistItem = { key: string; label: string; hint: string; done: boolean; href: string; short: string };

export type ReadinessStore = {
  logoUrl: string | null;
  coverUrl: string | null;
  description: string;
  openingHours: string;
  /** "Produtos sob consulta": a loja não precisa cadastrar o estoque */
  catalogOnRequest: boolean;
  /** garagem: o catálogo são os veículos */
  sellsVehicles?: boolean;
  category?: { slug: string };
};

export type ReadinessCounts = {
  /** produtos disponíveis */
  products: number;
  /** todos os produtos, com os esgotados (sem isto, vale `products`) */
  registered?: number;
  /** produtos disponíveis com foto */
  withPhoto: number;
  coupons: number;
  /** veículos à venda (só garagem) */
  vehicles?: number;
  /** pacientes, nas profissões que têm ficha: só quantos */
  clients?: number;
  /** trabalhos publicados, em quem presta serviço */
  works?: number;
  /** baixou ou compartilhou o kit de divulgação, ou já recebeu visita pelo QR */
  shared: boolean;
};

export const READY_PRODUCTS = 5;
/** quem atende faz poucas coisas: três serviços já enchem a loja */
export const READY_SERVICES = 3;
/** sem pedido há mais que isso: loja parada */
export const STALLED_DAYS = 14;

/** Garagem (o catálogo são os veículos) e "produtos sob consulta" não precisam cadastrar produtos */
export const needsProducts = (s: Pick<ReadinessStore, "catalogOnRequest" | "sellsVehicles">) => !s.catalogOnRequest && !s.sellsVehicles;

/** O que cadastrar primeiro na loja que precisa de produtos e não tem nenhum; null = nada falta */
export function missingItems(
  store: Pick<ReadinessStore, "catalogOnRequest" | "sellsVehicles"> & { offersServices: boolean; category: { slug: string } },
  count: number,
): "produtos" | "serviços" | null {
  if (count > 0 || !needsProducts(store)) return null;
  return storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices }) === "service" ? "serviços" : "produtos";
}

/** Só atende. Pet shop ou oficina sem profissão no nome também vende produto: segue com os passos de loja */
const serves = (store: ReadinessStore, kit: TradeKit, pack: TradePack | null) => kit.items === "Serviços" && (pack !== null || SERVICE_CATEGORY_SLUGS.has(store.category?.slug ?? ""));

/** Cadastrar e mostrar, na palavra da loja. `photo` null = a profissão não mostra trabalho em foto */
function itemSteps(store: ReadinessStore, c: ReadinessCounts, kit: TradeKit, pack: TradePack | null): ChecklistItem[] {
  if (serves(store, kit, pack)) {
    const health = pack ? pack.kind === "health" : store.category?.slug === "saude";
    const photo = pack ? PRO_WORDS[pack.id].photo : health ? null : "um trabalho que você fez";
    const like = pack?.services.slice(0, 2).map((s) => s.name) ?? [];
    return [
      { key: "produtos", short: `cadastrar ${READY_SERVICES} serviços`, label: `Cadastre ${READY_SERVICES} serviços`, hint: like.length === 2 ? `Como ${like[0]} e ${like[1]}.` : "O cliente já sabe o que pedir.", done: c.products >= READY_SERVICES, href: "/painel/produtos" },
      ...(photo ? [{ key: "fotos", short: "a foto de um trabalho", label: `Mostre ${photo}`, hint: "Quem vê seu trabalho confia. Pode ser do celular.", done: (c.works ?? 0) > 0, href: "/painel/trabalhos/novo" }] : []),
    ];
  }
  const food = kit.items === "Cardápio";
  const items = food ? "itens do cardápio" : "produtos ou serviços";
  const few = food ? "itens" : "produtos";
  return [
    { key: "produtos", short: `cadastrar ${READY_PRODUCTS} ${items}`, label: `Cadastre ${READY_PRODUCTS} ${items}`, hint: "Com preço, o cliente já sabe o que pedir.", done: c.products >= READY_PRODUCTS, href: "/painel/produtos" },
    { key: "fotos", short: `foto em ${READY_PRODUCTS} ${few}`, label: `Coloque foto em ${READY_PRODUCTS} ${few}`, hint: `${food ? "Prato" : "Produto"} com foto vende mais. Pode ser do celular.`, done: c.withPhoto >= READY_PRODUCTS, href: "/painel/produtos" },
  ];
}

/** `kit`: o da profissão (panelKit). A nutricionista atende, não expõe produto: os passos dela são outros. `pack`: a profissão reconhecida */
export function checklistItems(store: ReadinessStore, c: ReadinessCounts, kit: TradeKit = KITS.standard, pack: TradePack | null = null) {
  const hours = parseHours(store.openingHours);
  const care = kit.id === "nutri";
  const service = serves(store, kit, pack);
  const items: ChecklistItem[] = [
    { key: "logo", short: "o logo", label: "Envie o logo", hint: "Lojas com logo recebem mais cliques.", done: Boolean(store.logoUrl), href: "/painel/loja?secao=visual" },
    ...(care ? [] : [{ key: "capa", short: "a foto de capa", label: "Coloque uma foto de capa", hint: service ? "Você trabalhando, ou o seu espaço." : "A fachada ajuda o cliente a te achar.", done: Boolean(store.coverUrl), href: "/painel/loja?secao=visual" }]),
    { key: "horarios", short: "os horários", label: "Informe os horários", hint: "Mostramos “Aberto agora” automaticamente.", done: Object.values(hours).some((d) => d.length > 0), href: "/painel/loja?secao=horarios" },
    ...(store.sellsVehicles
      ? [
          {
            key: "veiculos",
            short: "cadastrar os veículos à venda",
            label: "Cadastre seus veículos",
            hint: "Várias fotos, preço, pagamento e se aceita troca.",
            done: (c.vehicles ?? 0) > 0,
            href: "/painel/veiculos",
          },
        ]
      : []),
    // produtos sob consulta: o painel diz que não precisa cadastrar o estoque, então os passos saem da lista
    ...(!needsProducts(store)
      ? []
      : care
      ? [{ key: "produtos", short: "cadastrar 1 serviço", label: "Cadastre seu primeiro serviço", hint: "A consulta, com preço e tempo.", done: c.products > 0, href: "/painel/produtos" }]
      : itemSteps(store, c, kit, pack)),
    { key: "descricao", short: "a descrição", label: "Escreva uma descrição", hint: care ? "Conte como você atende em 2 ou 3 frases." : `Conte o que você ${service ? "faz" : "vende"} em 2 ou 3 frases.`, done: store.description.trim().length >= 20, href: "/painel/loja?secao=sobre" },
    // cupom vale na sacola: veículo e loja só sob consulta não passam por ela
    // e há profissão em que o conselho não deixa usar desconto
    ...(care || pack?.careful.noPromo || store.sellsVehicles || (store.catalogOnRequest && c.products === 0) ? [] : [{ key: "cupom", short: "um cupom", label: "Crie um cupom", hint: "Um cupom de boas-vindas ajuda no primeiro pedido.", done: c.coupons > 0, href: "/painel/cupons/novo" }]),
    // quem só guarda fichas de uma profissão antiga não é chamado a cadastrar mais
    ...(kit.people && kit.tabs.includes("clients")
      ? [{ key: "paciente", short: "cadastrar o primeiro paciente", label: "Cadastre seu primeiro paciente", hint: "Nome e WhatsApp já bastam.", done: (c.clients ?? 0) > 0, href: "/painel/pacientes/novo" }]
      : []),
    { key: "divulgar", short: "divulgar a loja (cartaz, status e link)", label: "Divulgue sua loja", hint: "Baixe o cartaz, poste no status ou mande o link.", done: c.shared, href: "/painel/divulgar" },
  ];
  // loja sem nada cadastrado: o resto não traz pedido, e esse passo passa na frente
  if ((c.registered ?? c.products) === 0) items.sort((a, b) => Number(b.key === "produtos") - Number(a.key === "produtos"));
  return { items, done: items.filter((i) => i.done).length, total: items.length };
}

/** Sem pedido nos últimos STALLED_DAYS dias (ou nunca) */
export function isStalled(lastOrderAt: Date | null, now = new Date()): boolean {
  return !lastOrderAt || now.getTime() - lastOrderAt.getTime() > STALLED_DAYS * 86_400_000;
}

/** Data do último pedido no admin: "05/03"; de outro ano, "20/12/2025" (para não parecer recente) */
export function lastOrderLabel(at: Date, now = new Date()): string {
  const sameYear = date(at, { year: "numeric" }) === date(now, { year: "numeric" });
  return date(at, sameYear ? { day: "2-digit", month: "2-digit" } : { day: "2-digit", month: "2-digit", year: "numeric" });
}

/** Mensagem pronta sobre os itens que podem ficar melhores: ensina o caminho e não fala do que está na loja. `area`: o nome no menu dela (itemsTitle) */
export function itemsMessage(storeName: string, count: number, site: string, area = "Produtos"): string {
  const n = count === 1 ? "1 item da sua loja que pode ficar mais fácil de pedir" : `${count} itens da sua loja que podem ficar mais fáceis de pedir`;
  return `Oi, ${storeName}! Aqui é do Vitraa. Vi ${n}. No app, toque em Painel › ${area} › Conferir: o app mostra como é hoje e como fica, e você arruma com um toque. Dá para desfazer. O link é ${site}/painel/produtos/conferir. Se quiser, eu te ajudo por aqui.`;
}

/** Mensagem pronta para o admin chamar o lojista no WhatsApp */
export function activationMessage(storeName: string, items: readonly ChecklistItem[], garage = false): string {
  const missing = items.filter((i) => !i.done).map((i) => i.short);
  if (!missing.length)
    return `Oi, ${storeName}! Aqui é do Vitraa. Sua loja está completa. Que tal divulgar o link no status hoje para chegar o primeiro ${garage ? "contato" : "pedido"}? Posso te ajudar.`;
  const list = missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(", ")} e ${missing[missing.length - 1]}`;
  return `Oi, ${storeName}! Aqui é do Vitraa. Vi que na sua loja ainda falta: ${list}. Posso te ajudar a completar? Leva poucos minutos.`;
}

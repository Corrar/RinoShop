import { itemsText } from "@/lib/addons";
import { parsePayments, parseZones } from "@/lib/cart";
import { neverOpens, parseHours } from "@/lib/hours";
import { acceptingNow } from "@/lib/order-pause";
import { isHealthStore } from "@/lib/portfolio";
import { worksFirst } from "@/lib/ready-items";
import { storeServiceKind } from "@/lib/service-kinds";
import { missingItems } from "@/lib/store-readiness";
import { sectionHref } from "@/lib/store-sections";
import { packOf } from "@/lib/trade-packs";
import { normalize } from "@/lib/utils";
import { catalogWord, storeKindOf } from "@/lib/verticals";
import type { ChoicePoints } from "./choices";
import { countForSale, onRequestLeft } from "./on-request";
import { REVIEW_WEIGHTS, type ReviewFinding, type StoreReview } from "./types";

/* ==========================================================================
   As regras da revisão: fatos da loja → o que está atrapalhando. Sem banco e sem IA.
   Só entra o que é verdade para aquela loja: garagem, escola, serviço e sob consulta
   têm regras próprias, e o que a loja escolheu de propósito não vira aviso.
   ========================================================================== */

export const MAX_FINDINGS = 6;
/** fora da lista há mais que isso: já não é "acabou hoje" */
const OLD_DAYS = 30;
/** loja de roupa: peça vendida é o normal; só vale falar quando junta */
const MANY_SOLD = 10;

export type ReviewItem = {
  name: string;
  section: string;
  description: string;
  image: string | null;
  available: boolean;
  /** à venda, mas acabou tudo numa escolha obrigatória (o filtro "Não dá para pedir" de Produtos) */
  stuck: boolean;
  /** remédio com receita: só por conversa */
  receipt: boolean;
  /** curso com mensalidade: não vai para a sacola */
  course: boolean;
  /** sob orçamento */
  quote: boolean;
  updatedAt: Date;
  /** roupa com tamanho ou cor, à venda e sem a quantidade de cada um (lib/variants.ts): o id da peça */
  uncounted?: string | null;
};

export type ReviewFacts = {
  store: {
    status: string;
    /** o serviço que a loja escolheu no cadastro (trade-kits) */
    trade?: string | null;
    offersServices: boolean;
    serviceKind: string | null;
    name: string;
    tagline: string;
    description: string;
    tags: string;
    categoryOther: string | null;
    logoUrl: string | null;
    coverUrl: string | null;
    whatsapp: string | null;
    phone: string | null;
    openingHours: string;
    catalogOnRequest: boolean;
    sellsVehicles: boolean;
    acceptingOrders: boolean;
    pausedUntil: Date | null;
    deliveryAvailable: boolean;
    pickupAvailable: boolean;
    deliveryFee: number | null;
    deliveryZones: unknown;
    deliveryZonesOnly: boolean;
    payments: string;
    pixKey: string | null;
    category: { slug: string };
  };
  /** segunda categoria */
  extraCategory: string | null;
  items: readonly ReviewItem[];
  /** o que atrapalha nas escolhas (choices.ts); ausente = não deu para olhar */
  choices?: ChoicePoints;
  /** itens que o conferente marcou, fora os de `choices`; null = a conferência falhou agora */
  problems: number | null;
  /** veículos à venda */
  vehicles: number;
  /** trabalhos realizados */
  works: number;
  now: Date;
};

/** null = olhou e está certo; undefined = não se aplica a esta loja (não conta como olhado) */
type Check = ReviewFinding | null | undefined;
const when = (applies: boolean, bad: boolean, finding: () => ReviewFinding): Check => (applies ? (bad ? finding() : null) : undefined);
const text = (n: number, one: string, more: string) => `${itemsText(n)} ${n === 1 ? one : more}`;
const produtos = (filtro: string) => `/painel/produtos?filtro=${filtro}`;

const search = (name: string) => `/painel/produtos?q=${encodeURIComponent(name.trim().slice(0, 60))}`;

/** "Porções" e "porção", "Bebidas" e "bebida": o mesmo nome de seção */
const singular = (section: string) =>
  normalize(section)
    .split(/\s+/)
    .map((w) => (w.length < 4 ? w : w.replace(/(?:oes|aes)$/, "ao").replace(/ns$/, "m").replace(/([rz])es$/, "$1").replace(/([aeou])is$/, "$1l").replace(/([^s])s$/, "$1")))
    .join(" ");

function alikeSections(items: readonly ReviewItem[]): [string, string] | null {
  const seen = new Map<string, string>();
  for (const name of new Set(items.map((i) => i.section.trim()).filter(Boolean))) {
    const other = seen.get(singular(name));
    if (other) return [other, name];
    seen.set(singular(name), name);
  }
  return null;
}

/** Nomes que o cliente vê duas vezes sem saber a diferença: mesma seção e mesma descrição. Foto diferente em cada um já separa */
function repeatedNames(items: readonly ReviewItem[]): { name: string; times: number }[] {
  const groups = new Map<string, ReviewItem[]>();
  for (const i of items) {
    if (!i.available) continue;
    const key = [i.name, i.section, i.description].map((t) => normalize(t)).join("|");
    groups.set(key, [...(groups.get(key) ?? []), i]);
  }
  return [...groups.values()].filter((g) => g.length > 1 && !(g.every((i) => i.image) && new Set(g.map((i) => i.image)).size === g.length)).map((g) => ({ name: g[0].name.trim(), times: g.length }));
}

/** "Combo 2 açaís, Kit 3 pizzas e mais 1" */
const some = (names: readonly string[]) => {
  const list = names.slice(0, 2).map((n) => short(n, 28));
  return names.length > 2 ? `${list.join(", ")} e mais ${names.length - 2}` : list.join(" e ");
};
/** o cadastro do item, já nas opções */
const optionsOf = (id: string) => `/painel/produtos/${id}#opcoes`;
const short = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

export function reviewStore({ store, items, choices, problems, vehicles, works, extraCategory, now }: ReviewFacts): StoreReview {
  const kind = storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices });
  const service = kind === "service";
  const fashion = kind === "fashion";
  const word = catalogWord(kind);
  const has = items.length > 0;
  const garage = store.sellsVehicles && !has;
  const school = has && !store.catalogOnRequest && items.every((i) => i.course);
  /** vai alguma coisa para a sacola */
  const bag = items.some((i) => !i.receipt && !i.course);
  const live = store.status === "ACTIVE";

  const hours = parseHours(store.openingHours);
  const noHours = Object.keys(hours).length === 0;
  const neverOpen = !noHours && (neverOpens(hours) || Object.values(hours).every((d) => !d?.length));
  // com a loja fechada só passa pedido de orçamento (placeNew, em lib/orders.ts)
  const closedStops = items.some((i) => i.available && !i.receipt && !i.course && !i.quote);

  const zones = parseZones(store.deliveryZones);
  const forSale = countForSale(items.map((i) => ({ available: i.available, requiresPrescription: i.receipt })));
  const nothing = has && !items.some((i) => i.available && !i.stuck) && !store.catalogOnRequest;
  const stuck = items.filter((i) => i.available && i.stuck).length;
  const noPhoto = items.filter((i) => !i.image).length;
  const old = items.filter((i) => !i.available && now.getTime() - i.updatedAt.getTime() > OLD_DAYS * 86_400_000).length;
  const uncounted = items.filter((i) => i.uncounted);
  const repeated = repeatedNames(items);
  const sections = alikeSections(items);
  const missing = missingItems(store, items.length);

  const { once, repeated: twice, written } = choices ?? { once: [], repeated: [], written: [] };
  const about = { ...store, categorySlug: store.category.slug };
  const trade = storeServiceKind(about);
  const health = isHealthStore({ serviceKind: store.serviceKind, categorySlug: store.category.slug, extraCategorySlug: extraCategory });
  // quem não pode mostrar resultado como propaganda não ouve que falta trabalho
  const result = !health && !school && !garage && !packOf(about)?.careful.noResults && (worksFirst(about) || (service && trade !== "other" && trade !== "health"));

  // na ordem de quem trava mais, dentro de cada peso
  const checks: Check[] = [
    when(true, store.status === "REJECTED" || store.status === "SUSPENDED", () => ({
      id: "fora-do-ar", weight: "stops", title: "Sua loja está fora do ar", why: "O cliente não encontra a loja até isso ser resolvido.", label: "Ver o motivo", href: "/painel",
    })),
    // a pausa com hora marcada acaba sozinha; a chave de voltar fica no Início, com a loja no ar
    when(live && (bag || school), !acceptingNow(store, now) && !store.pausedUntil, () => ({
      id: "pausada", weight: "stops", title: "Pedidos pausados", why: "O cliente não consegue pedir até você ligar de novo.", label: "Voltar a receber", href: "/painel",
    })),
    when(true, neverOpen, () => ({
      id: "sempre-fechada",
      weight: closedStops ? "stops" : "hurts",
      title: "A loja está fechada todos os dias",
      why: closedStops ? "O cliente vê a loja fechada e não consegue pedir em nenhum dia." : "O cliente vê a loja sempre fechada.",
      label: "Arrumar os horários",
      href: sectionHref("horarios"),
    })),
    when(!garage && !store.catalogOnRequest, missing !== null, () => ({
      id: "vazia",
      weight: "stops",
      title: missing === "serviços" ? "Nenhum serviço cadastrado" : fashion ? "Nenhuma peça cadastrada" : "Nenhum produto cadastrado",
      why: "O cliente abre a loja e não acha nada para escolher.",
      label: "Cadastrar",
      href: "/painel/produtos",
    })),
    when(garage, vehicles === 0, () => ({
      id: "sem-veiculo", weight: "stops", title: "Nenhum veículo à venda", why: "O cliente abre a loja e não acha nenhum veículo.", label: "Cadastrar um veículo", href: "/painel/veiculos",
    })),
    when(has && !store.catalogOnRequest, nothing, () => ({
      id: "nada-a-venda",
      weight: "stops",
      title: fashion ? "Nenhuma peça à venda" : "Nenhum item à venda",
      // roupa vendida sai da página
      why: fashion && !stuck ? "A peça vendida sai da página: o cliente abre a loja vazia." : "O cliente vê tudo como esgotado.",
      label: fashion ? "Ver as peças" : "Ver os itens",
      href: produtos(stuck ? "parados" : "esgotados"),
    })),
    when(has && !nothing, stuck > 0, () => ({
      id: "parados",
      weight: "stops",
      title: text(stuck, "não pode ser pedido", "não podem ser pedidos"),
      why: "Acabou tudo numa escolha obrigatória, e o cliente vê esgotado.",
      label: "Ver quais são",
      href: produtos("parados"),
    })),
    when(bag && store.deliveryAvailable, store.deliveryZonesOnly && !zones.length, () => ({
      id: "entrega-sem-bairro",
      weight: "stops",
      title: "Entrega ligada sem nenhum bairro",
      why: "Quem escolhe entrega não consegue terminar o pedido.",
      label: "Colocar os bairros",
      href: sectionHref("entrega"),
    })),
    when(garage || (store.catalogOnRequest && !bag), !store.whatsapp?.trim() && !store.phone?.trim(), () => ({
      id: "sem-contato",
      weight: "stops",
      title: "Falta o WhatsApp da loja",
      why: "Aqui o cliente compra conversando, e não tem por onde chamar.",
      label: "Colocar o WhatsApp",
      href: sectionHref("contato"),
    })),

    when(store.catalogOnRequest && has, onRequestLeft({ catalogOnRequest: store.catalogOnRequest, categories: [store.category.slug, extraCategory] }, forSale), () => ({
      id: "sob-consulta",
      weight: "hurts",
      title: `“Sob consulta” ligado com ${itemsText(forSale)} à venda`,
      why: `Depois do ${word}, o cliente ainda lê para perguntar no WhatsApp. Se você já cadastrou tudo, desligue.`,
      label: `Mostrar só o ${word}`,
      href: sectionHref("tipo"),
      act: "off-request",
      done: `Pronto. O ${word} aparece primeiro agora.`,
    })),
    when(!neverOpen, noHours, () => ({
      id: "sem-horario", weight: "hurts", title: "Falta o horário da loja", why: "O cliente não sabe se você está aberto agora.", label: "Colocar os horários", href: sectionHref("horarios"),
    })),
    // o pedido vai assim mesmo, com "combine com a loja" no lugar da escolha
    when(bag, !store.deliveryAvailable && !store.pickupAvailable, () => ({
      id: "como-recebe",
      weight: "hurts",
      title: service ? "Falta dizer onde você atende" : "Sem entrega nem retirada",
      why: service ? "O cliente precisa perguntar onde vai ser o atendimento." : "O cliente precisa perguntar como vai receber o pedido.",
      label: service ? "Dizer onde atendo" : "Escolher como entrega",
      href: sectionHref("entrega"),
    })),
    // em serviço, combinar o deslocamento é o normal
    when(bag && !service && store.deliveryAvailable && !store.deliveryZonesOnly, store.deliveryFee == null && !zones.length, () => ({
      id: "taxa", weight: "hurts", title: "Entrega sem taxa definida", why: "O cliente fecha o pedido sem saber quanto paga pela entrega.", label: "Colocar a taxa", href: sectionHref("entrega"),
    })),
    // nenhuma forma marcada vale todas (parsePayments): o que falta de verdade é a chave de quem só aceita Pix
    when(bag, parsePayments(store.payments).join() === "PIX" && !store.pixKey?.trim(), () => ({
      id: "pix-sem-chave", weight: "hurts", title: "Falta a sua chave Pix", why: "A loja só aceita Pix, e o cliente não vê para onde pagar.", label: "Colocar a chave", href: sectionHref("pagamento"),
    })),
    when(fashion && has, uncounted.length > 0, () => ({
      id: "sem-quantidade",
      weight: "hurts",
      title: `${uncounted.length} ${uncounted.length === 1 ? "peça" : "peças"} com tamanho e sem quantidade`,
      why: "O cliente pode pedir um tamanho que já acabou.",
      label: "Colocar as quantidades",
      href: uncounted.length === 1 ? `/painel/produtos/${uncounted[0].uncounted}` : produtos("semquantidade"),
    })),
    when(choices !== undefined, once.length > 0, () => ({
      id: "combo-uma-vez",
      weight: "hurts",
      title: once.length === 1 ? `“${short(once[0].name, 32)}” é montado uma vez só` : `${once.length} combos são montados uma vez só`,
      why: once.length === 1 ? `Vêm ${once[0].units}, mas o cliente escolhe uma vez, e você não sabe o que vai em cada um.` : `Vem mais de um, mas o cliente escolhe uma vez só: ${some(once.map((o) => o.name))}.`,
      label: once.length === 1 ? "Abrir o item" : "Arrumar todos",
      href: once.length === 1 ? optionsOf(once[0].id) : "/painel/produtos/conferir",
    })),
    when(choices !== undefined, twice.length > 0, () => ({
      id: "escolha-repetida",
      weight: "hurts",
      title: twice.length === 1 ? `“${short(twice[0].group, 20)}” aparece ${twice[0].times} vezes em ${short(twice[0].name, 28)}` : `${twice.length} itens com escolha repetida`,
      why: `${twice[0].both ? "O cliente é obrigado a escolher a mesma coisa de novo para conseguir pedir." : "O cliente não sabe em qual delas escolher."} Deixe uma só${twice.length > 1 ? ` em ${some(twice.map((t) => t.name))}` : ""}.`,
      label: twice.length === 1 ? "Abrir o item" : "Abrir o primeiro",
      href: optionsOf(twice[0].id),
    })),
    when(has && problems !== null, (problems ?? 0) > 0, () => ({
      id: "cobranca",
      weight: "hurts",
      title: `Confira o jeito de cobrar de ${itemsText(problems ?? 0)}`,
      why: "Do jeito que está, o cliente pode não entender o preço ou o que escolher.",
      label: "Conferir",
      href: "/painel/produtos/conferir",
    })),
    // serviço vende sem foto do item: para ele contam os trabalhos, logo abaixo
    when(has && !service && !school, noPhoto > 0, () => ({
      id: "sem-foto",
      weight: noPhoto * 2 >= items.length ? "hurts" : "better",
      title: text(noPhoto, "sem foto", "sem foto"),
      why: "O cliente não vê como é antes de escolher.",
      label: "Colocar as fotos",
      href: produtos("semfoto"),
    })),
    when(items.length > 1, repeated.length > 0, () => ({
      id: "repetidos",
      weight: "hurts",
      title: repeated.length === 1 ? `“${short(repeated[0].name, 32)}” aparece ${repeated[0].times} vezes` : `${repeated.length} nomes aparecem mais de uma vez`,
      why: "O cliente não sabe qual deles escolher.",
      label: "Ver os itens",
      href: repeated.length === 1 ? search(repeated[0].name) : "/painel/produtos",
    })),
    when(result, works === 0, () => ({
      id: "trabalhos",
      weight: worksFirst(about) ? "hurts" : "better",
      title: "Nenhum trabalho seu na página",
      why: "O cliente quer ver o resultado antes de chamar.",
      label: "Mostrar um trabalho",
      href: "/painel/trabalhos/novo",
    })),

    when(choices !== undefined, written.length > 0, () => ({
      id: "combo-escrito",
      weight: "better",
      title: written.length === 1 ? `“${short(written[0].name, 32)}” está só escrito` : `${written.length} combos estão só escritos`,
      why: written.length === 1 ? `Ligue ${some(written[0].items)} ao combo, e o cliente escolhe o sabor e as opções de cada um.` : `Ligue os itens de ${some(written.map((w) => w.name))}, e o cliente escolhe as opções de cada um.`,
      label: written.length === 1 ? "Abrir o item" : "Abrir o primeiro",
      href: `/painel/produtos/${written[0].id}`,
    })),
    when(items.length > 1, sections !== null, () => ({
      id: "secoes",
      weight: "better",
      title: `Seções parecidas: ${short(sections![0], 16)} e ${short(sections![1], 16)}`,
      why: "O cliente procura em uma e não acha o que está na outra.",
      label: "Juntar as seções",
      href: "/painel/produtos/organizar",
    })),
    when(fashion && has && !nothing, old >= MANY_SOLD, () => ({
      id: "vendidas",
      weight: "better",
      title: `${old} peças vendidas há mais de ${OLD_DAYS} dias`,
      why: "A lista fica mais fácil de usar sem elas. Apague as que não voltam.",
      label: "Ver as vendidas",
      href: produtos("esgotados"),
    })),
    when(!fashion && has && !nothing, old > 0, () => ({
      id: "esgotados",
      weight: "better",
      title: text(old, `esgotado há mais de ${OLD_DAYS} dias`, `esgotados há mais de ${OLD_DAYS} dias`),
      why: "O cliente acha que falta muita coisa. Ligue o que voltou e apague o que não volta.",
      label: "Ver os esgotados",
      href: produtos("esgotados"),
    })),
    when(true, !store.logoUrl || !store.coverUrl, () => ({
      id: "visual",
      weight: "better",
      title: store.logoUrl ? "Falta a capa" : store.coverUrl ? "Falta o logo" : "Falta o logo e a capa",
      why: "É a primeira coisa que o cliente vê e o que ele guarda da loja.",
      label: store.logoUrl ? "Colocar a capa" : store.coverUrl ? "Colocar o logo" : "Colocar as imagens",
      href: sectionHref("visual"),
    })),
    when(true, store.description.trim().length < 20, () => ({
      id: "descricao", weight: "better", title: "Falta contar o que a loja faz", why: "Quem ainda não conhece você não sabe o que esperar.", label: "Escrever a descrição", href: sectionHref("sobre"),
    })),
  ];
  const seen = checks.filter((c) => c !== undefined);
  const findings = seen
    .filter((c) => c !== null)
    .sort((a, b) => REVIEW_WEIGHTS.indexOf(a.weight) - REVIEW_WEIGHTS.indexOf(b.weight))
    .slice(0, MAX_FINDINGS);
  return { findings, checked: seen.length };
}

import { describe, expect, it } from "vitest";
import { MAX_FINDINGS, reviewStore, type ReviewFacts, type ReviewItem } from "@/lib/store-review/rules";

const NOW = new Date("2026-12-29T15:00:00Z");
const WEEK = JSON.stringify({ "0": [], "1": [["08:00", "18:00"]], "2": [], "3": [], "4": [], "5": [], "6": [] });
const CLOSED = JSON.stringify({ "0": [], "1": [], "2": [], "3": [], "4": [], "5": [], "6": [] });
const item = (over: Partial<ReviewItem> = {}): ReviewItem => ({
  name: "Item", section: "Lanches", description: "", image: "/f.jpg", available: true, stuck: false, receipt: false, course: false, quote: false, updatedAt: NOW, ...over,
});
const many = (n: number, over: Partial<ReviewItem> = {}) => Array.from({ length: n }, (_, i) => item({ name: `Item ${i + 1}`, ...over }));

const store: ReviewFacts["store"] = {
  status: "ACTIVE", offersServices: false, serviceKind: null, name: "Loja Um", tagline: "", description: "Lanches feitos na hora, todos os dias.", tags: "", categoryOther: null,
  logoUrl: "/l.jpg", coverUrl: "/c.jpg", whatsapp: "18999990000", phone: null, openingHours: WEEK, catalogOnRequest: false, sellsVehicles: false,
  acceptingOrders: true, pausedUntil: null, deliveryAvailable: false, pickupAvailable: true, deliveryFee: null, deliveryZones: [], deliveryZonesOnly: false,
  payments: "PIX,CARD,CASH", pixKey: null, category: { slug: "lanches" },
};
const facts = (s: Partial<ReviewFacts["store"]> = {}, f: Partial<Omit<ReviewFacts, "store">> = {}): ReviewFacts => ({ store: { ...store, ...s }, items: many(3), problems: 0, vehicles: 0, works: 0, extraCategory: null, now: NOW, ...f });
const run = (s: Partial<ReviewFacts["store"]> = {}, f: Partial<Omit<ReviewFacts, "store">> = {}) => reviewStore(facts(s, f)).findings;
const ids = (...a: Parameters<typeof run>) => run(...a).map((x) => x.id);
const find = (id: string, ...a: Parameters<typeof run>) => run(...a).find((x) => x.id === id);

describe("loja certa", () => {
  it("nada para arrumar, e conta só o que olhou de verdade", () => {
    const r = reviewStore(facts());
    expect(r.findings).toEqual([]);
    expect(r.checked).toBeGreaterThan(8);
    // loja vazia não tem item para conferir
    expect(reviewStore(facts({}, { items: [] })).checked).toBeLessThan(r.checked);
  });
});

describe("o cliente não consegue pedir", () => {
  it("fora do ar por decisão do Vitraa; em análise não é coisa que a loja resolve", () => {
    expect(find("fora-do-ar", { status: "REJECTED" })).toMatchObject({ weight: "stops", href: "/painel" });
    expect(ids({ status: "SUSPENDED" })[0]).toBe("fora-do-ar");
    expect(ids({ status: "PENDING" })).toEqual([]);
  });

  it("pausa sem hora para voltar; a que volta sozinha foi escolha da loja", () => {
    expect(find("pausada", { acceptingOrders: false })).toMatchObject({ weight: "stops", href: "/painel" });
    expect(ids({ acceptingOrders: false, pausedUntil: new Date("2026-12-29T16:00:00Z") })).toEqual([]);
    expect(ids({ acceptingOrders: false, pausedUntil: new Date("2026-12-29T14:00:00Z") })).toEqual([]);
    // no Início a chave só aparece com a loja no ar
    expect(ids({ acceptingOrders: false, status: "PENDING" })).toEqual([]);
    // garagem não recebe pedido pelo app
    expect(ids({ acceptingOrders: false, sellsVehicles: true }, { items: [], vehicles: 2 })).toEqual([]);
  });

  it("fechada todos os dias trava o pedido; horário vazio só deixa em dúvida", () => {
    expect(find("sempre-fechada", { openingHours: CLOSED })).toMatchObject({ weight: "stops", href: "/painel/loja?secao=horarios" });
    expect(find("sem-horario", { openingHours: "{}" })).toMatchObject({ weight: "hurts", href: "/painel/loja?secao=horarios" });
    // só orçamento passa com a loja fechada
    expect(find("sempre-fechada", { openingHours: CLOSED }, { items: many(2, { quote: true }) })?.weight).toBe("hurts");
    expect(find("sempre-fechada", { openingHours: CLOSED, sellsVehicles: true }, { items: [], vehicles: 1 })?.weight).toBe("hurts");
  });

  it("loja nova sem nada: pede o cadastro uma vez só, com a palavra certa", () => {
    expect(find("vazia", {}, { items: [] })).toMatchObject({ title: "Nenhum produto cadastrado", weight: "stops", href: "/painel/produtos" });
    expect(find("vazia", { category: { slug: "beleza" } }, { items: [] })?.title).toBe("Nenhum serviço cadastrado");
    expect(ids({}, { items: [] })).toEqual(["vazia"]);
    // sob consulta sem itens e garagem não precisam de produto
    expect(ids({ catalogOnRequest: true }, { items: [] })).toEqual([]);
    expect(ids({ sellsVehicles: true }, { items: [], vehicles: 1 })).toEqual([]);
  });

  it("garagem sem veículo à venda", () => {
    expect(find("sem-veiculo", { sellsVehicles: true }, { items: [], vehicles: 0 })).toMatchObject({ weight: "stops", href: "/painel/veiculos" });
    expect(ids({ sellsVehicles: true }, { items: many(3), vehicles: 0 })).toEqual([]);
  });

  it("tudo esgotado vira um aviso só", () => {
    expect(ids({}, { items: many(3, { available: false, updatedAt: new Date("2026-10-01") }) })).toEqual(["nada-a-venda"]);
    expect(find("nada-a-venda", {}, { items: many(2, { available: false }) })?.href).toBe("/painel/produtos?filtro=esgotados");
    expect(find("nada-a-venda", {}, { items: many(2, { stuck: true }) })?.href).toBe("/painel/produtos?filtro=parados");
    // quem vende sob consulta segue atendendo pela conversa
    expect(ids({ catalogOnRequest: true }, { items: many(2, { available: false }) })).toEqual([]);
  });

  it("item à venda que ninguém consegue pedir", () => {
    expect(find("parados", {}, { items: [...many(3), item({ name: "Pizza", stuck: true })] })).toMatchObject({ title: "1 item não pode ser pedido", weight: "stops", href: "/painel/produtos?filtro=parados" });
  });

  it("entrega só nos bairros da lista, com a lista vazia", () => {
    expect(find("entrega-sem-bairro", { deliveryAvailable: true, deliveryZonesOnly: true, deliveryFee: 500 })).toMatchObject({ weight: "stops", href: "/painel/loja?secao=entrega" });
    expect(ids({ deliveryAvailable: true, deliveryZonesOnly: true, deliveryZones: [{ neighborhood: "Centro", fee: 500 }] })).toEqual([]);
  });

  it("garagem ou sob consulta sem telefone nenhum", () => {
    const mute = { whatsapp: null, phone: "" };
    expect(find("sem-contato", { ...mute, catalogOnRequest: true }, { items: [] })).toMatchObject({ weight: "stops", href: "/painel/loja?secao=contato" });
    expect(ids({ ...mute, sellsVehicles: true }, { items: [], vehicles: 1 })).toEqual(["sem-contato"]);
    expect(ids({ whatsapp: null, phone: "1833330000", catalogOnRequest: true }, { items: [] })).toEqual([]);
    // com sacola o pedido chega pelo app
    expect(ids(mute)).toEqual([]);
  });
});

describe("sob consulta", () => {
  it("com cardápio pronto resolve em um toque", () => {
    const f = find("sob-consulta", { catalogOnRequest: true }, { items: many(34) });
    expect(f).toMatchObject({ act: "off-request", href: "/painel/loja?secao=tipo", done: "Pronto. O cardápio aparece primeiro agora." });
    expect(f?.title).toContain("34");
    expect(find("sob-consulta", { catalogOnRequest: true, category: { slug: "moda" } }, { items: many(12) })?.done).toBe("Pronto. O catálogo aparece primeiro agora.");
  });
  it("poucos itens, ramo que vende assim e farmácia: foi de propósito", () => {
    expect(ids({ catalogOnRequest: true }, { items: many(9) })).toEqual([]);
    expect(ids({ catalogOnRequest: true, category: { slug: "mercados" } }, { items: many(20) })).toEqual([]);
    expect(ids({ catalogOnRequest: true, category: { slug: "farmacias" } }, { items: many(90) })).toEqual([]);
    // esgotado e remédio com receita não contam
    expect(ids({ catalogOnRequest: true }, { items: [...many(9), item({ name: "A", available: false }), item({ name: "B", receipt: true })] })).toEqual([]);
  });
});

describe("como recebe e como paga", () => {
  it("sem entrega nem retirada o pedido vai, mas sem dizer como: atrapalha, não trava", () => {
    expect(find("como-recebe", { pickupAvailable: false })).toMatchObject({ title: "Sem entrega nem retirada", weight: "hurts", href: "/painel/loja?secao=entrega" });
    expect(find("como-recebe", { pickupAvailable: false, category: { slug: "beleza" }, serviceKind: "beauty" }, { works: 2 })?.title).toBe("Falta dizer onde você atende");
    expect(ids({ pickupAvailable: false }, { items: many(3, { course: true }) })).toEqual([]);
  });
  it("entrega sem taxa nem bairro; grátis e serviço a combinar estão certos", () => {
    expect(find("taxa", { deliveryAvailable: true })).toMatchObject({ weight: "hurts", href: "/painel/loja?secao=entrega" });
    expect(ids({ deliveryAvailable: true, deliveryFee: 0 })).toEqual([]);
    expect(ids({ deliveryAvailable: true, deliveryZones: [{ neighborhood: "Centro", fee: 400 }] })).toEqual([]);
    expect(ids({ deliveryAvailable: true, category: { slug: "beleza" }, serviceKind: "beauty" }, { works: 1 })).toEqual([]);
  });
  it("só Pix e sem chave; lista de pagamentos vazia vale todas, então não é problema", () => {
    expect(find("pix-sem-chave", { payments: "PIX" })).toMatchObject({ weight: "hurts", href: "/painel/loja?secao=pagamento" });
    expect(ids({ payments: "PIX", pixKey: "chave" })).toEqual([]);
    expect(ids({ payments: "" })).toEqual([]);
  });
});

describe("itens", () => {
  it("jeito de cobrar vai para a tela de conferir", () => {
    expect(find("cobranca", {}, { problems: 1 })).toMatchObject({ title: "Confira o jeito de cobrar de 1 item", href: "/painel/produtos/conferir" });
    // a conferência falhou: não diz nada, nem conta como olhada
    expect(reviewStore(facts({}, { problems: null })).checked).toBe(reviewStore(facts()).checked - 1);
  });
  it("sem foto pesa mais quando é a maior parte, e serviço e escola não são cobrados", () => {
    expect(find("sem-foto", {}, { items: [...many(2, { image: null }), item({ name: "Outro" })] })).toMatchObject({ title: "2 itens sem foto", weight: "hurts", href: "/painel/produtos?filtro=semfoto" });
    expect(find("sem-foto", {}, { items: [...many(4), item({ name: "Outro", image: null })] })).toMatchObject({ title: "1 item sem foto", weight: "better" });
    expect(ids({ category: { slug: "beleza" }, serviceKind: "beauty" }, { items: many(3, { image: null }), works: 1 })).toEqual([]);
    expect(ids({}, { items: many(3, { image: null, course: true }) })).toEqual([]);
  });
  it("mesmo item duas vezes: abre a busca pelo nome", () => {
    const twice = [item({ name: "X-Burger" }), item({ name: "x-burger " }), item({ name: "Suco" })];
    expect(find("repetidos", {}, { items: twice })).toMatchObject({ title: "“X-Burger” aparece 2 vezes", href: "/painel/produtos?q=X-Burger" });
    expect(find("repetidos", {}, { items: [...twice, item({ name: "Suco" })] })).toMatchObject({ title: "2 nomes aparecem mais de uma vez", href: "/painel/produtos" });
  });
  it("mesmo nome que o cliente sabe separar não é repetido", () => {
    expect(ids({}, { items: [item({ name: "Calabresa", section: "Pizzas" }), item({ name: "Calabresa", section: "Esfihas" })] })).toEqual([]);
    expect(ids({}, { items: [item({ name: "Vestido", image: "/a.jpg" }), item({ name: "Vestido", image: "/b.jpg" })] })).toEqual([]);
    expect(ids({}, { items: [item({ name: "Bolo", description: "Para 10" }), item({ name: "Bolo", description: "Para 20" })] })).toEqual([]);
    expect(ids({}, { items: [item({ name: "Bolo" }), item({ name: "Bolo", available: false })] })).toEqual([]);
  });
  it("seções quase iguais", () => {
    expect(find("secoes", {}, { items: [item({ name: "A", section: "Porção" }), item({ name: "B", section: "Porções" })] })).toMatchObject({ title: "Seções parecidas: Porção e Porções", weight: "better", href: "/painel/produtos/organizar" });
    expect(ids({}, { items: [item({ name: "A", section: "bebidas" }), item({ name: "B", section: "Bebidas" })] })).toEqual(["secoes"]);
    expect(ids({}, { items: [item({ name: "A", section: "Pizza doce" }), item({ name: "B", section: "Pizza salgada" })] })).toEqual([]);
  });
  it("esgotado há mais de um mês; o de ontem não", () => {
    const old = item({ name: "Velho", available: false, updatedAt: new Date("2026-11-01") });
    expect(find("esgotados", {}, { items: [...many(3), old] })).toMatchObject({ title: "1 item esgotado há mais de 30 dias", weight: "better", href: "/painel/produtos?filtro=esgotados" });
    expect(ids({}, { items: [...many(3), item({ name: "Novo", available: false })] })).toEqual([]);
  });
});

describe("cara da loja", () => {
  it("logo e capa juntos em um aviso", () => {
    expect(find("visual", { logoUrl: null, coverUrl: null })).toMatchObject({ title: "Falta o logo e a capa", weight: "better", href: "/painel/loja?secao=visual" });
    expect(find("visual", { coverUrl: null })?.title).toBe("Falta a capa");
    expect(find("descricao", { description: " oi " })).toMatchObject({ weight: "better", href: "/painel/loja?secao=sobre" });
  });
  it("quem vende pelo resultado, sem nenhum trabalho mostrado", () => {
    const project = { category: { slug: "servicos" }, serviceKind: "project", description: "Projetos para a sua casa e o seu comércio." };
    expect(find("trabalhos", project)).toMatchObject({ weight: "hurts", href: "/painel/trabalhos/novo" });
    expect(ids(project, { works: 1 })).toEqual([]);
    expect(find("trabalhos", { category: { slug: "beleza" }, serviceKind: "beauty" })?.weight).toBe("better");
    // o conselho não deixa mostrar resultado: a loja não ouve que falta trabalho
    expect(ids({ category: { slug: "pet-shop" }, serviceKind: "pet", offersServices: true, name: "Clínica Lua", categoryOther: "Médica veterinária" })).not.toContain("trabalhos");
    expect(ids({ category: { slug: "saude" }, serviceKind: "health" })).toEqual([]);
    expect(ids({ category: { slug: "beleza" }, serviceKind: "beauty" }, { extraCategory: "saude" })).toEqual([]);
    expect(ids({ category: { slug: "servicos" }, serviceKind: "other" }, { items: many(3, { course: true }) })).toEqual([]);
  });
});

describe("a lista", () => {
  const messy = { openingHours: CLOSED, acceptingOrders: false, logoUrl: null, description: "", deliveryAvailable: true, payments: "PIX" };
  const items = [...many(4, { image: null }), item({ name: "Pizza", stuck: true }), item({ name: "Velho", available: false, updatedAt: new Date("2026-01-01") })];
  it("no máximo seis, o mais grave primeiro, sem id repetido", () => {
    const r = run(messy, { items, problems: 2 });
    expect(r).toHaveLength(MAX_FINDINGS);
    expect(new Set(r.map((x) => x.id)).size).toBe(r.length);
    const rank = { stops: 0, hurts: 1, better: 2 };
    expect(r.map((x) => rank[x.weight])).toEqual(r.map((x) => rank[x.weight]).sort());
    expect(r[0].id).toBe("pausada");
  });
  it("textos curtos, sem travessão nem promessa", () => {
    const all = [...run(messy, { items, problems: 2 }), ...run({ catalogOnRequest: true, logoUrl: null }, { items: many(40) }), ...run({ status: "REJECTED", pickupAvailable: false, openingHours: "{}" }, { items: [] })];
    for (const f of all) {
      expect(`${f.title} ${f.why} ${f.label} ${f.done ?? ""}`).not.toMatch(/—|–|vend(er|a) mais|undefined|null/);
      expect(f.title.length, f.title).toBeLessThanOrEqual(60);
      expect(f.why.length, f.why).toBeLessThanOrEqual(130);
      expect(f.label.length, f.label).toBeLessThanOrEqual(26);
      expect(f.href).toMatch(/^\/painel/);
    }
  });
});

describe("loja de roupa", () => {
  const shop = { category: { slug: "moda" } };
  const long = new Date("2026-11-01");
  const sold = (n: number, updatedAt = long) => many(n, { available: false, updatedAt }).map((i, k) => ({ ...i, name: `Vendida ${k}` }));

  it("peça com tamanho e sem quantidade: um aviso só, com o caminho certo", () => {
    expect(find("sem-quantidade", shop, { items: [...many(3), item({ name: "Vestido azul", uncounted: "p9" })] })).toMatchObject({
      weight: "hurts", title: "1 peça com tamanho e sem quantidade", href: "/painel/produtos/p9",
    });
    const all = run(shop, { items: many(9, { uncounted: "p" }) });
    expect(all.map((f) => f.id)).toEqual(["sem-quantidade"]);
    expect(all[0]).toMatchObject({ title: "9 peças com tamanho e sem quantidade", href: "/painel/produtos?filtro=semquantidade" });
    expect(ids(shop)).toEqual([]);
  });

  it("vendida é o normal: só fala quando junta muita há mais de 30 dias", () => {
    expect(ids(shop, { items: [...many(3), ...sold(9)] })).toEqual([]);
    expect(ids(shop, { items: [...many(3), ...sold(40, NOW)] })).toEqual([]);
    const all = run(shop, { items: [...many(3), ...sold(12)] });
    expect(all.map((f) => f.id)).toEqual(["vendidas"]);
    expect(all[0]).toMatchObject({ weight: "better", title: "12 peças vendidas há mais de 30 dias" });
    // tudo vendido: vale só o aviso de que não há nada à venda
    expect(ids(shop, { items: sold(12) })).toEqual(["nada-a-venda"]);
    expect(find("nada-a-venda", shop, { items: sold(12) })).toMatchObject({ title: "Nenhuma peça à venda", why: "A peça vendida sai da página: o cliente abre a loja vazia." });
  });

  it("os outros ramos seguem com o aviso de esgotados", () => {
    expect(ids({}, { items: [...many(3), ...sold(12)] })).toEqual(["esgotados"]);
    expect(ids({}, { items: many(3, { uncounted: "p" }) })).toEqual([]);
  });
});

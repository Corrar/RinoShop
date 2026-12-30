/** Início de cada profissão: o bloco principal, os números, os títulos e os atalhos. Lojas inventadas. */
import { describe, expect, it } from "vitest";
import { agendaOpens, cellsOf, homeOf, keepsSecret, type CellKey, type HomeGroup, type HomeUse } from "@/lib/home-kit";
import { panelKit, type PanelStore } from "@/lib/painel-kit";
import { packOf } from "@/lib/trade-packs";

type Over = Partial<Omit<PanelStore, "category">>;
const NONE: HomeUse = { timed: false, quotes: false, takesQuotes: true, classes: false, preorder: false, empty: false };
function home(name: string, slug: string, use: Partial<HomeUse> = {}, over: Over = {}, clientsOn = true) {
  const store: PanelStore = { name, category: { slug }, booking: use.timed ? { mode: "TIME" } : {}, ...over };
  const kit = panelKit(store, clientsOn);
  return { kit, ...homeOf(store, kit, packOf({ ...store, categorySlug: slug }), { ...NONE, ...use }) };
}
const group = (...a: Parameters<typeof home>) => home(...a).group;
const ORDERS: CellKey[] = ["new", "preparing", "ready"];

describe("a tabela do desenho", () => {
  const T: [HomeGroup, string, CellKey[], [string, string, Partial<HomeUse>?, Over?][]][] = [
    ["clients", "Consultas", ["coming", "back", "people"], [["Nutricionista Lia", "saude"], ["Nutrição Bruna Alves", "servicos", { timed: true }], ["Consultório Lia", "saude", {}, { trade: "nutri" }]]],
    ["timed", "Atendimentos", ["clients", "free", "back"], [
      ["Barbearia do Téo", "beleza", { timed: true }], ["Nina Manicure", "beleza", { timed: true }], ["Salão de Beleza Flor", "beleza", { timed: true }], ["Lia Estética", "beleza", { timed: true }],
      ["Banho e Tosa Totó", "pet", { timed: true }], ["Personal Rui", "servicos", { timed: true }],
      // um serviço "sob orçamento" ou uma turma não tira a agenda de quem vive dela
      ["Barbearia do Téo", "beleza", { timed: true, quotes: true, classes: true }],
      // sem profissão no nome, o horário marcado já diz
      ["Espaço Lia", "beleza", { timed: true }],
    ]],
    ["timed", "Consultas", ["clients", "free", "back"], [["Psicóloga Clara Reis", "saude", { timed: true }], ["Fisioterapeuta Ivo", "servicos", { timed: true }], ["Dentista Bia", "saude", { timed: true }]]],
    ["quotes", "Serviços", ["toAnswer", "waitingClient", "accepted"], [
      ...["Eletricista Beto", "Encanador Zeca", "Pedreiro Tião", "Pintor Davi", "Marcenaria Ipê", "Arquiteta Lara", "Lua Fotografia", "Decoração de festas Mel", "Silva Advocacia"].map((n): [string, string, Partial<HomeUse>] => [n, "servicos", { quotes: true }]),
      // marca a visita com hora, mas o dia começa pelo preço
      ["Eletricista Beto", "servicos", { quotes: true, timed: true }],
      // acabou de entrar: nada cadastrado ainda
      ["Eletricista Beto", "servicos", { empty: true }],
      ["Beto Reis", "servicos", { quotes: true }],
    ]],
    ["classes", "Vendas", ["lessons", "enrollments", "seats"], [
      ["Professora Rosa", "servicos", { classes: true }], ["Professora de inglês Rosa", "servicos", { classes: true, timed: true }], ["Escola de Idiomas Mundo", "servicos", { classes: true, timed: true }], ["Escola de Música Sol", "outros", { classes: true }],
    ]],
    ["preorder", "Vendas", ["dueToday", "dueTomorrow", "dueWeek"], [
      ["Confeitaria da Nina", "acai-e-doces", { preorder: true }], ["Bolos da Lia", "padarias", { preorder: true }], ["Salgados da Bia", "lanches", { preorder: true }], ["Bolos da Lia", "outros", { preorder: true }],
      // encomenda em quem presta serviço ou tem profissão reconhecida: o dia continua sendo o que é para entregar
      ["Bolos da Lia", "outros", { preorder: true }, { offersServices: true }], ["Buffet Sabor", "servicos", { preorder: true }], ["Personalizados da Lia", "presentes", { preorder: true }, { offersServices: true }],
      ...["Costureira Rosa", "Marcenaria Ipê", "Ateliê de Costura Flor"].map((n): [string, string, Partial<HomeUse>] => [n, "servicos", { preorder: true }]),
    ]],
    ["kitchen", "Vendas", ORDERS, [["Lanches do Zé", "lanches"], ["Açaí do Porto", "acai-e-doces"], ["Pizzaria Sol", "pizzarias"], ["Restaurante Sabor", "restaurantes"], ["Confeitaria da Nina", "acai-e-doces"]]],
    ["fashion", "Vendas", ["orders", "low", "stale"], [["Lia Modas", "moda"], ["Passo Certo", "calcados"], ["Lia Modas", "moda", { preorder: true }]]],
    ["garage", "Vendas", ["vehicles", "views"], [["Garagem do Ivo", "automotivo", {}, { sellsVehicles: true }]]],
    ["shop", "Vendas", ORDERS, [["Mercado Bom Dia", "mercados"], ["Papelaria Risco", "presentes"], ["Farmácia Vida", "farmacias"], ["Loja do Beto", "outros"]]],
  ];
  it.each(T)("%s: %s", (g, title, cells, stores) => {
    for (const s of stores) {
      const h = home(...s);
      expect(h, s[0]).toMatchObject({ group: g, salesTitle: title, cells });
      expect(new Set(h.shortcuts).size, s[0]).toBe(6);
    }
  });
});

describe("o que a loja usa de verdade", () => {
  it("sem hora marcada não há agenda; quem só recebe pedidos fica com pedidos", () => {
    expect(group("Barbearia do Téo", "beleza")).toBe("shop");
    expect(group("Psicóloga Clara Reis", "saude")).toBe("shop");
    expect(group("Eletricista Beto", "servicos")).toBe("shop");
    expect(group("Eletricista Beto", "servicos", { timed: true })).toBe("timed");
    expect(group("Professora Rosa", "servicos")).toBe("shop");
    expect(group("Professora Rosa", "servicos", { timed: true })).toBe("timed");
  });
  it("a profissão gravada no cadastro já fala de horário, antes de ligar a hora marcada", () => {
    const h = home("Espaço do Beto", "beleza", { empty: true }, { trade: "barbeiro" });
    expect(h).toMatchObject({ group: "timed", salesTitle: "Atendimentos", bestTitle: "Mais pedidos" });
    expect(h.shortcuts).toEqual(["agenda", "hours", "works", "coupons", "loyalty", "share"]);
    expect(home("Clara Reis", "saude", {}, { trade: "psico" })).toMatchObject({ group: "timed", salesTitle: "Consultas" });
    expect(home("Clara Reis", "saude", {}, { trade: "psico" }).shortcuts).not.toContain("coupons");
    // ligada, tudo como sempre
    expect(home("Espaço do Beto", "beleza", { timed: true }, { trade: "barbeiro" }).shortcuts).toEqual(home("Barbearia do Téo", "beleza", { timed: true }).shortcuts);
    // turma, encomenda e pet shop que vende ração ficam com o que já usam; quem não marca hora também
    expect(group("Personal Rui", "servicos", { classes: true }, { trade: "personal" })).toBe("classes");
    expect(group("Ateliê", "beleza", { preorder: true }, { trade: "maquiagem" })).toBe("preorder");
    expect(group("Pet Feliz", "pet", {}, { trade: "banho-tosa" })).toBe("shop");
    expect(group("Beto Reis", "servicos", { empty: true }, { trade: "eletricista" })).toBe("quotes");
    // loja antiga, sem a profissão gravada: nada muda
    expect(home("Barbearia do Téo", "beleza", { empty: true })).toMatchObject({ group: "shop", salesTitle: "Vendas" });
  });
  it("sem o cofre das fichas, a nutricionista usa a agenda ou os pedidos", () => {
    expect(home("Nutricionista Lia", "saude", { timed: true }, {}, false)).toMatchObject({ group: "timed", salesTitle: "Consultas" });
    expect(home("Nutricionista Lia", "saude", {}, {}, false).group).toBe("shop");
  });
  it("vende produto e também marca hora: o dinheiro continua sendo de vendas", () => {
    expect(home("Pet Feliz", "pet", { timed: true }, { offersServices: true })).toMatchObject({ group: "timed", salesTitle: "Vendas" });
  });
});

describe("loja sem profissão reconhecida", () => {
  it("continua com o Início de hoje: fila, vendas, mais vendidos e os atalhos do kit", () => {
    for (const [name, slug, over] of [["Loja do Beto", "outros"], ["Mercado Bom Dia", "mercados"], ["Beto Reis", "servicos"], ["Espaço Lia", "beleza"], ["Casa do Eletricista", "casa-e-construcao"], ["Beto Reis", "servicos", { trade: "other" }]] as [string, string, Over?][]) {
      const h = home(name, slug, { empty: true }, over);
      expect(h, name).toMatchObject({ group: "shop", salesTitle: "Vendas", bestTitle: "Mais vendidos", cells: ORDERS });
      expect(h.shortcuts, name).toEqual(h.kit.shortcuts);
    }
  });
});

describe("orçamento", () => {
  it("só abre o dia com orçamento quem consegue receber um, ou já recebeu", () => {
    for (const [name, slug] of [["Mecânica do Ivo", "automotivo"], ["Marcenaria Ipê", "casa-e-construcao"], ["Cuidadora Rosa", "saude"]] as const) {
      expect(group(name, slug, { empty: true, takesQuotes: false }), name).toBe("shop");
      expect(group(name, slug, { empty: true }), name).toBe("quotes");
      expect(group(name, slug, { quotes: true, takesQuotes: false }), name).toBe("quotes");
    }
  });
  it("Orçamentos é o primeiro atalho do grupo, também na oficina e em quem marca hora; onde não chega nenhum, não aparece", () => {
    for (const [name, slug, over] of [["Mecânica do Ivo", "automotivo"], ["Lua Fotografia", "servicos", { offersServices: true }], ["Studio Tattoo Lua", "beleza"], ["Eletricista Beto", "servicos"]] as [string, string, Over?][])
      for (const timed of [false, true]) expect(home(name, slug, { quotes: true, timed }, over).shortcuts[0], name).toBe("quotes");
    const care = home("Cuidadora Rosa", "saude", { takesQuotes: false });
    expect(care.shortcuts).not.toContain("quotes");
    expect(new Set(care.shortcuts).size).toBe(6);
  });
});

it("segredo: saúde e advocacia, na mesma regra", () => {
  const secret = (name: string, discreet = false) => keepsSecret({ discreet, pack: packOf({ name, categorySlug: "servicos" }) });
  expect([secret("Silva Advocacia"), secret("Clínica Exemplo", true), secret("Eletricista Beto")]).toEqual([true, true, false]);
});

describe("títulos e atalhos", () => {
  it("os mais pedidos têm o nome certo, e quem atende paciente não mostra", () => {
    expect(home("Nutricionista Lia", "saude").bestTitle).toBeNull();
    expect(home("Barbearia do Téo", "beleza", { timed: true }).bestTitle).toBe("Mais pedidos");
    expect(home("Eletricista Beto", "servicos", { quotes: true }).bestTitle).toBe("Mais pedidos");
    expect(home("Pizzaria Sol", "pizzarias").bestTitle).toBe("Mais vendidos");
  });
  it("profissão que não pode fazer promoção não vê cupom, brinde nem anúncio nos atalhos", () => {
    for (const h of [home("Psicóloga Clara Reis", "saude", { timed: true }), home("Psicóloga Clara Reis", "saude"), home("Silva Advocacia", "servicos", { quotes: true }), home("Nutricionista Lia", "saude")])
      for (const k of ["coupons", "loyalty", "ads", "deal"]) expect(h.shortcuts, h.group).not.toContain(k);
    expect(home("Silva Advocacia", "servicos", { quotes: true }).shortcuts[0]).toBe("quotes");
    expect(home("Psicóloga Clara Reis", "saude", { timed: true }).shortcuts[0]).toBe("agenda");
  });
  it("a escola responde matrícula com um toque; a confeitaria mostra o que já fez", () => {
    expect(home("Escola de Idiomas Mundo", "servicos", { classes: true }).shortcuts[0]).toBe("enrollments");
    expect(home("Confeitaria da Nina", "acai-e-doces", { preorder: true }).shortcuts).toContain("works");
  });
});

describe("os três números", () => {
  const queue = { new: 2, preparing: 1, ready: 0 };
  const show = (h: Parameters<typeof cellsOf>[0], v: Parameters<typeof cellsOf>[1], o = {}) => cellsOf(h, v, queue, { service: false, agenda: true, people: { one: "Paciente", many: "Pacientes" }, ...o }).map((c) => `${c.value} ${c.label} ${c.href}${c.alert ? " !" : ""}`);
  it("singular e plural, e o que espera resposta chama atenção", () => {
    expect(show(home("Nutricionista Lia", "saude"), { coming: 1, back: 0, people: 1 })).toEqual(["1 Vem hoje /painel/agenda", "0 Para voltar /painel/pacientes?filtro=voltar", "1 Paciente /painel/pacientes"]);
    expect(show(home("Eletricista Beto", "servicos", { quotes: true }), { toAnswer: 3, waitingClient: 1, accepted: 2 })).toEqual(["3 Para responder /painel/pedidos/orcamentos !", "1 Esperando o cliente /painel/pedidos/orcamentos", "2 Aceitos /painel/pedidos/orcamentos"]);
  });
  it("sem ficha, quem volta está na Agenda; o bloco pode mandar para outro endereço", () => {
    const h = home("Barbearia do Téo", "beleza", { timed: true });
    expect(show(h, { clients: 4, free: { value: 2, href: "/painel/agenda?livre=1" }, back: 1 })).toEqual(["4 Clientes hoje /painel/agenda", "2 Livres hoje /painel/agenda?livre=1", "1 Para voltar /painel/agenda"]);
  });
  it("agenda desligada: as aulas levam às matrículas, e o bloco ainda pode escolher outro endereço", () => {
    const h = home("Escola de Música Sol", "servicos", { classes: true });
    const own = { lessons: 6, enrollments: 1, seats: 2 };
    expect(show(h, own)[0]).toBe("6 Aulas hoje /painel/agenda");
    expect(show(h, own, { agenda: false })[0]).toBe("6 Aulas hoje /painel/pedidos/matriculas");
    expect(show(h, { ...own, lessons: { value: 6, href: "/x" } }, { agenda: false })[0]).toBe("6 Aulas hoje /x");
    const files = { people: { one: "Paciente", many: "Pacientes" } };
    expect([agendaOpens({ timed: false, kit: files, store: { clientsTermsAt: new Date() } }), agendaOpens({ timed: false, kit: files, store: {} }), agendaOpens({ timed: true, kit: { people: null }, store: {} })]).toEqual([true, false, true]);
  });
  it("número que não existe não é inventado: entram os pedidos novos, ou a fila de sempre", () => {
    const h = home("Barbearia do Téo", "beleza", { timed: true });
    expect(show(h, { clients: 4, free: 2 })).toEqual(["4 Clientes hoje /painel/agenda", "2 Livres hoje /painel/agenda", "2 Novos pedidos /painel/pedidos !"]);
    expect(show(h, {}, { service: true })).toEqual(["2 Novos /painel/pedidos !", "1 Confirmados /painel/pedidos?aba=ACCEPTED"]);
    // pedido pronto que ficou de antes continua à vista
    expect(cellsOf(h, {}, { new: 0, preparing: 0, ready: 2 }, { service: true, agenda: true, people: null }).map((c) => c.label)).toEqual(["Novos", "Confirmados", "Prontos"]);
    expect(show(home("Eletricista Beto", "servicos"), {}, { service: true })).toHaveLength(3);
    expect(show(home("Lia Modas", "moda"), { low: 1, stale: 3 })).toEqual(["2 Novos pedidos /painel/pedidos !", "1 Acabando /painel/produtos?filtro=acabando", "3 Paradas /painel/produtos"]);
  });
});

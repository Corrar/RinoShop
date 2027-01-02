/** Início de cada profissão: o bloco principal, os números, os títulos e os atalhos. Lojas inventadas. */
import { describe, expect, it } from "vitest";
import { agendaOpens, cellsOf, homeOf, keepsSecret, type CellKey, type HomeGroup, type HomeUse } from "@/lib/home-kit";
import { panelKit, type PanelStore } from "@/lib/painel-kit";
import { PACKS, packOf } from "@/lib/trade-packs";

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
    // sem hora marcada, o dia é por período. Salão sem profissão no nome e clínica também vivem da agenda
    ["period", "Atendimentos", ["clients", "dueTomorrow", "new"], [
      ["Barbearia do Téo", "beleza"], ["Studio Olhar Sobrancelhas", "beleza"], ["Barbearia do Téo", "beleza", { empty: true }], ["Espaço do Beto", "beleza", {}, { trade: "barbeiro" }],
      ["Banho e Tosa Totó", "pet", {}, { offersServices: true }], ["Personal Rui", "servicos"], ["Studio Lia Cabelo e Unhas", "beleza"], ["Espaço Lia", "beleza"],
    ]],
    ["period", "Consultas", ["clients", "dueTomorrow", "new"], [["Psicóloga Clara Reis", "saude"], ["Clínica Vida", "saude"]]],
    ["period", "Serviços", ["clients", "dueTomorrow", "new"], [["Eletricista Beto", "servicos"], ["Mecânica do Ivo", "automotivo", {}, { offersServices: true }], ["Professora Rosa", "servicos"], ["Beto Reis", "servicos"]]],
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
  it("sem hora marcada, o dia por período; com ela, a agenda. Quem vende produto fica com pedidos", () => {
    expect(group("Eletricista Beto", "servicos", { timed: true })).toBe("timed");
    expect(group("Professora Rosa", "servicos", { timed: true })).toBe("timed");
    expect(group("Pet Feliz", "pet", {}, { trade: "banho-tosa" })).toBe("shop");
    expect(group("Pet Feliz", "pet", {}, { offersServices: true })).toBe("shop");
    expect(group("Personal Rui", "servicos", { classes: true }, { trade: "personal" })).toBe("classes");
    expect(group("Ateliê", "beleza", { preorder: true }, { trade: "maquiagem" })).toBe("preorder");
    expect(group("Beto Reis", "servicos", { empty: true }, { trade: "eletricista" })).toBe("quotes");
  });
  it("o dia vazio só aparece em quem vive da agenda", () => {
    for (const [name, slug] of [["Barbearia do Téo", "beleza"], ["Espaço Lia", "beleza"], ["Psicóloga Clara Reis", "saude"], ["Personal Rui", "servicos"]]) expect(home(name, slug).byDay, name).toBe(true);
    for (const [name, slug] of [["Eletricista Beto", "servicos"], ["Beto Reis", "servicos"], ["Professora Rosa", "servicos"]]) expect(home(name, slug).byDay, name).toBe(false);
  });
  it("loja que deixou de prestar serviço e esqueceu a hora marcada ligada: Início de loja", () => {
    expect(home("Casa do Bicho", "mercados", { timed: true }).group).toBe("shop");
  });
  it("profissão gravada ou só no nome: o mesmo Início", () => {
    expect(home("Espaço do Beto", "beleza", {}, { trade: "barbeiro" })).toEqual(home("Barbearia do Téo", "beleza"));
  });
  it("sem o cofre das fichas, a nutricionista usa a agenda", () => {
    expect(home("Nutricionista Lia", "saude", { timed: true }, {}, false)).toMatchObject({ group: "timed", salesTitle: "Consultas" });
    expect(home("Nutricionista Lia", "saude", {}, {}, false).group).toBe("shop");
  });
  it("vende produto e também marca hora: o dinheiro continua sendo de vendas", () => {
    expect(home("Pet Feliz", "pet", { timed: true }, { offersServices: true })).toMatchObject({ group: "timed", salesTitle: "Vendas" });
  });
});

describe("loja sem profissão reconhecida", () => {
  it("continua com o Início de hoje: fila, vendas, mais vendidos e os atalhos do kit", () => {
    for (const [name, slug, over] of [["Loja do Beto", "outros"], ["Mercado Bom Dia", "mercados"], ["Casa do Eletricista", "casa-e-construcao"]] as [string, string, Over?][]) {
      const h = home(name, slug, { empty: true }, over);
      expect(h, name).toMatchObject({ group: "shop", salesTitle: "Vendas", bestTitle: "Mais vendidos", cells: ORDERS });
      expect(h.shortcuts, name).toEqual(h.kit.shortcuts);
    }
  });
});

describe("orçamento", () => {
  it("só abre o dia com orçamento quem consegue receber um, ou já recebeu", () => {
    for (const [name, slug] of [["Mecânica do Ivo", "automotivo"], ["Marcenaria Ipê", "casa-e-construcao"], ["Cuidadora Rosa", "saude"]] as const) {
      expect(["shop", "period"], name).toContain(group(name, slug, { empty: true, takesQuotes: false }));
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
    for (const timed of [true, false]) expect(home("Barbearia do Téo", "beleza", { timed }).bestTitle).toBe("Mais pedidos");
    expect(home("Eletricista Beto", "servicos", { quotes: true }).bestTitle).toBe("Mais pedidos");
    expect(home("Mercado Bom Dia", "mercados").bestTitle).toBe("Mais vendidos");
    // na cozinha, o que mais sai está no bloco "O que tem hoje"
    expect(home("Pizzaria Sol", "pizzarias").bestTitle).toBeNull();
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
  it("cada profissão com os seus, sem repetir nem passar de seis; Clientes só em quem tem a área", () => {
    const own = (name: string, slug: string, use: Partial<HomeUse> = {}) => home(name, slug, { customers: true, ...use }).shortcuts;
    const barber = own("Barbearia do Téo", "beleza");
    expect(barber).toEqual(["customers", "services", "works", "hours", "loyalty", "share"]);
    expect(own("Eletricista Beto", "servicos", { quotes: true }).slice(0, 3)).toEqual(["quotes", "customers", "works"]);
    expect(own("Lua Fotografia", "servicos", { quotes: true }).slice(0, 3)).toEqual(["quotes", "works", "customers"]);
    expect(own("Açaí do Porto", "acai-e-doces")).toContain("addons");
    expect(own("Confeitaria da Nina", "acai-e-doces", { preorder: true })).toContain("customers");
    // saúde não recebe o atalho, mesmo com a área ligada
    expect(own("Psicóloga Clara Reis", "saude")).not.toContain("customers");
    expect(home("Barbearia do Téo", "beleza").shortcuts).toEqual(["services", "works", "hours", "loyalty", "share", "coupons"]);
    for (const id of Object.keys(PACKS)) {
      const s = home("Loja", "servicos", { customers: true, quotes: true }, { trade: id }).shortcuts;
      expect([s.length, new Set(s).size], id).toEqual([6, 6]);
    }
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
    // serviço não tem "Prontos" parado; cozinha tem
    expect(show(home("Pet Feliz", "pet"), {}, { service: true })).toHaveLength(2);
    expect(show(home("Lanches do Zé", "lanches"), {})).toHaveLength(3);
    expect(show(home("Barbearia do Téo", "beleza"), { clients: 1, dueTomorrow: { value: 2, href: "/x" } })).toEqual(["1 Cliente hoje /painel/agenda", "2 Amanhã /x", "2 Novos /painel/pedidos !"]);
    expect(show(home("Psicóloga Clara Reis", "saude"), { clients: 2, dueTomorrow: 0 })[0]).toBe("2 Pacientes hoje /painel/agenda");
    expect(show(home("Banho e Tosa Totó", "pet", { timed: true }), { clients: 1, free: 2, back: 0 })[0]).toBe("1 Pet hoje /painel/agenda");
    expect(show(home("Lia Modas", "moda"), { low: 1, stale: 3 })).toEqual(["2 Novos pedidos /painel/pedidos !", "1 Acabando /painel/produtos?filtro=acabando", "3 Paradas /painel/produtos"]);
  });
});

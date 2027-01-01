/** Painel conforme a profissão: o que muda no menu, na barra, no Criar, nos nomes e nos primeiros passos. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), usePathname: () => "/painel" }));
import { AppShell } from "@/components/shell/app-shell";
import { painelCreateActions } from "@/lib/painel-app-mode";
import { hiddenAreas, isShown, panelKit, type PanelStore } from "@/lib/painel-kit";
import { activationMessage, checklistItems, itemsMessage } from "@/lib/store-readiness";
import { KITS } from "@/lib/trade-kits";
import { packOf } from "@/lib/trade-packs";
import { itemsTitle } from "@/lib/verticals";
import { nextStep, weeklyDigestPush } from "@/lib/weekly-digest";

const store = (slug: string, over: Partial<PanelStore> = {}): PanelStore => ({ category: { slug }, booking: {}, name: "Loja Exemplo", ...over });
const nutri = store("servicos", { name: "Nutricionista Lia" });
const hrefs = (list: { href: string }[]) => list.map((a) => a.href);

describe("panelKit", () => {
  it("cada loja recebe o kit dela, e o nome da área é o mesmo do título da página", () => {
    expect(panelKit(store("mercados"), true)).toEqual(KITS.standard);
    expect(panelKit(store("pizzarias"), true)).toEqual(KITS.food);
    expect(panelKit(store("moda"), true)).toEqual(KITS.fashion);
    expect(panelKit(store("beleza"), true)).toEqual(KITS.quote);
    expect(panelKit(store("beleza", { booking: { mode: "TIME" } }), true)).toEqual(KITS.booking);
    expect(panelKit(nutri, true)).toEqual(KITS.nutri);
    expect((["food", "fashion", "service", "retail"] as const).map(itemsTitle)).toEqual(["Cardápio", "Peças", "Serviços", "Produtos"]);
    // garagem que também atende como serviço: a página diz Serviços, e o menu acompanha
    expect(panelKit(store("automotivo", { sellsVehicles: true, offersServices: true }), true)).toMatchObject({ id: "garage", items: "Serviços" });
  });
  it("sem o cofre, a nutricionista fica com Agenda e Pedidos, sem nada de pacientes", () => {
    const kit = panelKit(nutri, false);
    expect(kit).toMatchObject({ id: "nutri", tabs: ["agenda", "orders"], people: null });
    expect(kit.shortcuts).not.toContain("clients");
    expect(kit.shortcuts).not.toContain("back");
    // os 6 atalhos de sempre, só com telas que abrem para ela
    expect(kit.shortcuts).toHaveLength(6);
    expect(new Set(kit.shortcuts).size).toBe(6);
    for (const k of ["coupons", "deal", "loyalty", "ads", "works", "quotes", "delivery"]) expect(kit.shortcuts, k).not.toContain(k);
    // quem não tem ficha não muda com o cofre
    expect(panelKit(store("mercados"), false)).toEqual(KITS.standard);
  });
  it("mudou de profissão com fichas guardadas: o painel é o da profissão nova, com Pacientes a mais", () => {
    const was = { clientsTermsAt: new Date(0), trade: "other" };
    const kit = panelKit(store("pizzarias", was), true);
    expect(kit).toEqual({ ...KITS.food, people: KITS.nutri.people });
    // sem o cofre as fichas não abrem, e a barra dela não vira a da nutricionista
    expect(panelKit(store("pizzarias", was), false)).toEqual(KITS.food);
  });
});

describe("propaganda guardada", () => {
  const off = {};
  it("desligada, some; ligada, continua à vista para poder desligar", () => {
    const none = hiddenAreas(KITS.nutri, off);
    for (const h of ["/painel/cupons", "/painel/cupons/novo", "/painel/promocoes", "/painel/fidelidade", "/painel/destaques/novo", "/painel/trabalhos", "/painel/motoboys"]) expect(isShown(h, none), h).toBe(false);
    for (const h of ["/painel", "/painel/divulgar", "/painel/instagram", "/painel/pedidos"]) expect(isShown(h, none), h).toBe(true);
    const some = hiddenAreas(KITS.nutri, { coupons: true, loyalty: true, works: true, couriers: true });
    expect(["/painel/motoboys", "/painel/cupons", "/painel/fidelidade", "/painel/trabalhos", "/painel/promocoes"].map((h) => isShown(h, some))).toEqual([true, true, true, true, false]);
  });
  it("a indicação mora dentro de Cupons: ligada, o caminho até ela fica", () => {
    expect(isShown("/painel/cupons", hiddenAreas(KITS.nutri, { referral: true }))).toBe(true);
  });
  it("nas outras lojas nada some", () => {
    for (const k of Object.values(KITS).filter((x) => x.id !== "nutri")) expect(hiddenAreas(k, off), k.id).toEqual([]);
  });
});

describe("Criar", () => {
  const hidden = hiddenAreas(KITS.nutri, {});
  it("nutricionista: consulta, paciente, serviço, Assistente e Divulgar", () => {
    const list = painelCreateActions(false, KITS.nutri, hidden);
    expect(hrefs(list)).toEqual(["/painel/agenda?novo=1", "/painel/pacientes/novo", "/painel/produtos/novo", "/painel/assistente", "/painel/divulgar"]);
    expect(list.map((a) => a.label).slice(0, 3)).toEqual(["Marcar consulta", "Novo paciente", "Novo serviço"]);
    expect(hrefs(painelCreateActions(false, panelKit(nutri, false), hidden))).toEqual(["/painel/produtos/novo", "/painel/assistente", "/painel/divulgar"]);
    // cupom no ar: dá para criar outro
    expect(hrefs(painelCreateActions(false, KITS.nutri, hiddenAreas(KITS.nutri, { coupons: true })))).toContain("/painel/cupons/novo");
  });
  it("quem presta serviço cria serviço", () => {
    expect(painelCreateActions(false, KITS.booking)[0]).toMatchObject({ href: "/painel/produtos/novo", label: "Novo serviço" });
  });
});

describe("primeiros passos", () => {
  const row = { logoUrl: null, coverUrl: null, description: "", openingHours: "{}", catalogOnRequest: false };
  const none = { registered: 1, products: 0, withPhoto: 0, coupons: 0, clients: 0, shared: false };
  const keys = (kit = KITS.nutri, c = none) => checklistItems(row, c, kit).items.map((i) => i.key);
  it("nutricionista: seis passos, sem capa, cupom nem cinco fotos", () => {
    expect(keys()).toEqual(["logo", "horarios", "produtos", "descricao", "paciente", "divulgar"]);
    expect(keys(panelKit(nutri, false))).toEqual(["logo", "horarios", "produtos", "descricao", "divulgar"]);
    // loja vazia: o serviço passa na frente, como nas outras
    expect(keys(KITS.nutri, { ...none, registered: 0 })[0]).toBe("produtos");
    const done = checklistItems(row, { ...none, products: 1, clients: 1 }, KITS.nutri).items.filter((i) => i.done).map((i) => i.key);
    expect(done).toEqual(["produtos", "paciente"]);
    const texts = JSON.stringify(checklistItems(row, none, KITS.nutri).items);
    expect(texts).not.toMatch(/fachada|cupom|foto|produto(?!s")|vend/i);
    expect(texts).not.toMatch(/[—–]/);
  });
  it("as outras lojas seguem com os de sempre", () => {
    for (const kit of [KITS.standard, KITS.food, KITS.booking]) expect(keys(kit)).toEqual(["logo", "capa", "horarios", "produtos", "fotos", "descricao", "cupom", "divulgar"]);
    expect(checklistItems(row, none)).toEqual(checklistItems(row, none, KITS.standard));
  });
  it("quem atende: três serviços e um trabalho, na palavra da profissão; conselho que proíbe não pede foto nem cupom", () => {
    const pack = (name: string, slug: string) => packOf({ name, categorySlug: slug });
    const list = (slug: string, name: string, c = none) => checklistItems({ ...row, category: { slug } }, c, KITS.booking, pack(name, slug)).items;
    const barber = list("beleza", "Barbearia do Téo");
    expect(barber.map((i) => i.key)).toEqual(["logo", "capa", "horarios", "produtos", "fotos", "descricao", "cupom", "divulgar"]);
    expect(barber.find((i) => i.key === "produtos")?.label).toBe("Cadastre 3 serviços");
    expect(barber.find((i) => i.key === "fotos")).toMatchObject({ label: "Mostre um corte que você fez", href: "/painel/trabalhos/novo", done: false });
    expect(list("beleza", "Barbearia do Téo", { ...none, products: 3, works: 1 } as typeof none).filter((i) => i.done).map((i) => i.key)).toEqual(["produtos", "fotos"]);
    expect(list("saude", "Psicóloga Clara Reis").map((i) => i.key)).toEqual(["logo", "capa", "horarios", "produtos", "descricao", "divulgar"]);
    expect(list("saude", "Clínica Vida").map((i) => i.key)).not.toContain("fotos");
    // pet shop sem profissão no nome vende produto também: passos de loja
    expect(list("pet", "Pet Feliz").find((i) => i.key === "produtos")?.label).toBe("Cadastre 5 produtos ou serviços");
  });
  it("cozinha: itens do cardápio", () => {
    const kit = panelKit(store("pizzarias"), true);
    expect(checklistItems({ ...row, category: { slug: "pizzarias" } }, none, kit).items.find((i) => i.key === "produtos")?.label).toBe("Cadastre 5 itens do cardápio");
  });
  it("convite do admin e resumo da semana falam dos mesmos passos", () => {
    const { items } = checklistItems(row, none, KITS.nutri);
    expect(activationMessage("Lia", items)).toMatch(/cadastrar 1 serviço.*primeiro paciente/);
    const complete = items.map((i) => ({ ...i, done: true }));
    for (const stats of [{ views: 3, contacts: 0, orders: 2 }, { views: 3, contacts: 0, orders: 0 }]) expect(nextStep(complete, stats, false, false, true).text).not.toMatch(/cupom|fidelidade/);
    const push = weeklyDigestPush({ storeId: "s", storeName: "Lia", stats: { views: 3, contacts: 0, orders: 0 }, items: complete, loyaltyEnabled: false, noPromo: true });
    expect(push.body).toContain("poste o link da loja");
  });
  it("a mensagem do admin leva ao nome que está na tela da loja", () => {
    expect(itemsMessage("Lia", 2, "https://exemplo.test", "Serviços")).toContain("Painel › Serviços › Conferir");
  });
});

describe("barra do celular", () => {
  const item = (href: string, label: string, badge?: number) => ({ href, label, icon: null, badge });
  const shell = (tabs: ReturnType<typeof item>[]) =>
    renderToStaticMarkup(createElement(AppShell, { groups: [{ items: [item("/painel", "Início"), item("/painel/pedidos", "Pedidos", 3), item("/painel/agenda", "Agenda")] }], tabs } as never));
  it("Pedidos fora da barra: o ponto do Mais avisa dos pedidos novos", () => {
    expect(shell([item("/painel", "Início"), item("/painel/agenda", "Agenda")])).toContain("Mais (há itens pedindo atenção)");
    expect(shell([item("/painel", "Início"), item("/painel/pedidos", "Pedidos", 3)])).not.toContain("Mais (há itens pedindo atenção)");
  });
});

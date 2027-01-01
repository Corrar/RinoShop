/** Área Clientes: quem tem, o que cada profissão anota e a aba do celular. */
import { describe, expect, it } from "vitest";
import { barOf, cardOf, peopleOf, customersTab, hasCustomers } from "@/lib/client-card";
import { homeOf, type HomeUse } from "@/lib/home-kit";
import { panelKit, type PanelStore } from "@/lib/painel-kit";
import { PACKS, packOf, type PackId } from "@/lib/trade-packs";

const store = (slug: string, name = "Loja Exemplo", over: Partial<PanelStore> = {}): PanelStore => ({ category: { slug }, booking: {}, name, ...over });
const TIME = { booking: { mode: "TIME" } };
const labels = (s: PanelStore) => cardOf(s).fields.map((f) => f.label);

describe("quem tem a área", () => {
  it("toda loja de serviço, quem marca hora e a confeitaria", () => {
    for (const s of [
      store("beleza"),
      store("beleza", "Barbearia Exemplo", TIME),
      store("servicos", "Exemplo Eletricista"),
      store("saude", "Psicóloga Lia"),
      store("pet", "Banho e Tosa Exemplo"),
      store("automotivo", "Oficina Mecânica Exemplo"),
      store("outros", "Loja Exemplo", { offersServices: true }),
      store("outros", "Loja Exemplo", TIME),
      store("acai-e-doces", "Doces da Lia Confeitaria"),
      store("padarias", "Loja Exemplo", { trade: "confeitaria" }),
      store("acai-e-doces", "Bolos da Nina"),
    ])
      expect(hasCustomers(s), `${s.category.slug} ${s.name}`).toBe(true);
  });
  it("comida no balcão, roupa, mercado e garagem, não", () => {
    for (const s of [store("pizzarias"), store("lanches", "Pastel da Praça"), store("acai-e-doces", "Açaí do Porto"), store("moda"), store("mercados"), store("padarias", "Padaria Exemplo"), store("automotivo", "Carros Exemplo", { sellsVehicles: true }), store("presentes", "Bolos da Nina")])
      expect(hasCustomers(s), `${s.category.slug} ${s.name}`).toBe(false);
  });
  it("quem usa fichas de pacientes fica com Pacientes, também depois de trocar de profissão", () => {
    expect(hasCustomers(store("saude", "Nutricionista Lia"))).toBe(false);
    expect(hasCustomers(store("beleza", "Barbearia Exemplo", { clientsTermsAt: new Date(0) }))).toBe(false);
  });
});

describe("a palavra", () => {
  it("saúde tem pacientes, com profissão reconhecida ou só pelo ramo; as outras, clientes", () => {
    for (const s of [store("saude", "Psicóloga Lia"), store("servicos", "Fisioterapeuta Caio"), store("servicos", "Loja Exemplo", { trade: "dentist" }), store("saude"), store("outros", "Loja Exemplo", { offersServices: true, serviceKind: "health" })])
      expect(peopleOf(s), s.name!).toEqual({ one: "Paciente", many: "Pacientes" });
    // a farmácia que marca hora, o veterinário (fala com o dono do bicho) e quem só tem saúde na segunda categoria
    for (const s of [store("beleza", "Barbearia Exemplo"), store("farmacias", "Farmácia Exemplo", TIME), store("pet", "Veterinária Exemplo"), store("servicos", "Exemplo Advocacia"), store("acai-e-doces", "Confeitaria Exemplo"), { ...store("beleza"), extraCategory: { slug: "saude" } }])
      expect(peopleOf(s), s.name!).toEqual({ one: "Cliente", many: "Clientes" });
  });
  it("diz paciente só onde o Início também diz", () => {
    for (const id of Object.keys(PACKS) as PackId[])
      for (const slug of ["saude", "servicos", "beleza", "pet"]) {
        const s = store(slug, "Loja Exemplo", { trade: id });
        const who = homeOf({ ...s, name: s.name! }, panelKit(s, true), packOf({ ...s, categorySlug: slug }), {} as HomeUse).who?.[0];
        expect(peopleOf(s).one === "Paciente", `${id} ${slug}`).toBe(who === "Paciente");
      }
  });
});

describe("o que se anota", () => {
  it("campos da profissão, no máximo quatro, com chaves que não se repetem", () => {
    expect(labels(store("beleza", "Barbearia Exemplo"))).toEqual(["Corte", "Máquina", "Barba"]);
    expect(labels(store("beleza", "Salão Exemplo de Cabelos"))).toEqual(["Cor ou fórmula", "Química", "Alergia"]);
    expect(labels(store("beleza", "Esmalteria Exemplo"))).toEqual(["Formato", "Cor", "Alergia"]);
    expect(labels(store("beleza", "Studio de Sobrancelhas"))).toEqual(["Modelo", "Henna ou cor", "Alergia"]);
    expect(labels(store("pet", "Banho e Tosa Exemplo"))).toEqual(["Nome do pet", "Raça", "Porte", "Cuidado"]);
    expect(labels(store("automotivo", "Lava-jato Exemplo"))).toEqual(["Veículo", "Placa", "Km"]);
    expect(labels(store("servicos", "Léo Personal Trainer"))).toEqual(["Objetivo", "Limitação"]);
    expect(labels(store("servicos", "Exemplo Fotografia"))).toEqual(["Data", "Local"]);
    expect(labels(store("acai-e-doces", "Confeitaria Exemplo"))).toEqual(["Datas", "Preferências", "Alergia"]);
    expect(labels(store("servicos", "Exemplo Eletricista"))).toEqual(["Endereço do serviço", "Equipamento"]);
    expect(labels(store("servicos", "Loja Exemplo", { trade: "jardineiro" }))).toEqual(["Endereço do serviço"]);
    // sem profissão no nome, o ramo escolhido ainda diz
    expect(labels(store("outros", "Loja Exemplo", { offersServices: true, serviceKind: "pet" }))).toHaveLength(4);
  });
  it("as outras ficam só com a observação", () => {
    for (const s of [store("servicos", "Exemplo Contabilidade"), store("beleza"), store("servicos", "Costureira Nina")]) expect(cardOf(s), s.name!).toEqual({ fields: [], note: true, services: true });
  });
  it("saúde e advocacia: nenhum campo, nenhuma observação e nem o nome do serviço", () => {
    for (const s of [
      store("saude"),
      store("saude", "Fisioterapeuta Caio"),
      store("servicos", "Psicóloga Lia"),
      store("servicos", "Exemplo Advocacia"),
      store("servicos", "Loja Exemplo", { trade: "advogado" }),
      store("outros", "Loja Exemplo", { offersServices: true, serviceKind: "health" }),
      { ...store("beleza", "Barbearia Exemplo"), extraCategory: { slug: "saude" } },
    ])
      expect(cardOf(s), `${s.category.slug} ${s.name}`).toEqual({ fields: [], note: false, services: false });
    expect(cardOf(store("pet", "Veterinária Exemplo"))).toEqual({ fields: [], note: false, services: true });
  });
});

describe("aba do celular", () => {
  it("só de quem vive da agenda", () => {
    expect(customersTab(store("beleza", "Barbearia Exemplo"))).toBe(true);
    expect(customersTab(store("beleza", "Loja Exemplo", TIME))).toBe(true);
    for (const s of [store("beleza"), store("servicos", "Exemplo Eletricista"), store("servicos", "Exemplo Fotografia", TIME), store("acai-e-doces", "Confeitaria Exemplo"), store("pet", "Banho e Tosa Exemplo"), store("saude", "Nutricionista Lia", TIME)]) expect(customersTab(s), s.name!).toBe(false);
  });
  it("a primeira do kit fica; nas outras lojas, e na nutricionista com ou sem cofre, a barra é a do kit", () => {
    const bar = (s: PanelStore, on = true) => barOf(s, panelKit(s, on));
    expect(bar(store("beleza", "Barbearia Exemplo", TIME))).toEqual(["/painel/agenda", "/painel/clientes"]);
    expect(bar(store("beleza", "Barbearia Exemplo"))).toEqual(["/painel/pedidos", "/painel/clientes"]);
    expect(bar(store("servicos", "Exemplo Eletricista"))).toEqual(["/painel/pedidos", "/painel/produtos"]);
    expect(bar(store("saude", "Nutricionista Lia"))).toEqual(["/painel/agenda", "/painel/pacientes"]);
    expect(bar(store("saude", "Nutricionista Lia"), false)).toEqual(["/painel/agenda", "/painel/pedidos"]);
  });
});

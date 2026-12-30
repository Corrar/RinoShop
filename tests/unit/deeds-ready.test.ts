/** O que o Assistente já traz pronto: só o costume da profissão e os fatos da loja. */
import { describe, expect, it } from "vitest";
import { applyDeed, checkDeed } from "@/lib/store-guide/deeds/check";
import { readyDeeds, readyRows } from "@/lib/store-guide/deeds/ready";
import { PACKS } from "@/lib/trade-packs";
import { barbeiro, doces, item, nutri, place, short } from "./deeds-kit";

const all = (at = nutri, pack = PACKS.nutri as typeof PACKS.nutri | null) => readyDeeds(at, pack);

describe("já deixei pronto", () => {
  it("põe tempo e retorno só no serviço que a profissão conhece e que está sem", () => {
    const at = place([item("Consulta", 180), item("Retorno", 80, { minutes: 30 }), item("Oficina de lanches", 90)]);
    const list = all(at).map((d) => short(d, at));
    expect(list).toContain("Consulta 60min");
    expect(list.some((x) => x.startsWith("Oficina"))).toBe(false);
    expect(list.some((x) => /^Retorno \d+min/.test(x))).toBe(false);
  });
  it("nunca preço, nome, horário nem item novo, em nenhuma profissão", () => {
    for (const pack of Object.values(PACKS)) {
      const at = place(pack.services.slice(0, 6).map((s, i) => item(s.name, 50 + i)), { about: "" });
      for (const d of readyDeeds(at, pack)) {
        expect(["time", "return", "about"]).toContain(d.kind);
        expect(checkDeed(d, at).ok).toBe(true);
      }
    }
  });
  it("o que foi feito não volta na lista", () => {
    const at = place([item("Consulta", 180), item("Retorno", 80)], { about: "" });
    const list = all(at);
    expect(list.length).toBeGreaterThan(1);
    expect(all(list.reduce((p, d) => applyDeed(p, d), at))).toEqual([]);
  });
  it("item escondido, por medida, sob orçamento ou por mês fica de fora", () => {
    const at = place([item("Consulta", 180, { on: false }), item("Consulta online", 0, { lock: "quote" }), item("Retorno", 80, { lock: "measure" })]);
    expect(all(at)).toEqual([]);
  });
  it("sem profissão ou loja de produto: nada de tempo", () => {
    expect(all(nutri, null)).toEqual([]);
    expect(all(doces, null)).toEqual([]);
  });
});

describe("texto da loja", () => {
  const text = (at: typeof nutri) => {
    const d = readyDeeds(at, null).find((x) => x.kind === "about");
    return d?.kind === "about" ? d.to : null;
  };
  it("só quando está vazio, com os nomes dos itens e nada mais", () => {
    expect(text(nutri)).toBeNull();
    expect(text({ ...nutri, about: "  " })).toBe("Aqui você encontra Consulta, Retorno, Consulta online, Plano alimentar e mais. Escolha o serviço e marque seu horário por aqui.");
    expect(text({ ...barbeiro, about: "", timed: false })).toMatch(/Escolha o serviço e peça por aqui\.$/);
    expect(text({ ...doces, about: "" })).toMatch(/^Aqui você encontra .* Escolha e faça seu pedido por aqui\.$/);
    expect(text({ ...doces, about: "" })).not.toMatch(/R\$|\d+ reais|melhor|garant/i);
  });
  it("loja sem item à mostra e farmácia: não escreve", () => {
    expect(text(place([], { about: "" }))).toBeNull();
    expect(text(place([item("Shampoo", 20)], { about: "", pharmacy: true }))).toBeNull();
  });
});

describe("a lista na tela", () => {
  it("junta tempo e retorno do mesmo serviço numa linha", () => {
    const at = place([item("Consulta", 180)], { about: "" });
    const rows = readyRows([{ kind: "time", id: "consulta", from: null, to: 60 }, { kind: "return", id: "consulta", from: null, to: 30 }], at);
    expect(rows).toEqual([{ title: "Consulta", text: "dura 1h · volta em 30 dias" }]);
    expect(readyRows([{ kind: "about", from: "", to: "Aqui você encontra Consulta." }], at)).toEqual([{ title: "Texto da loja", text: "Aqui você encontra Consulta." }]);
  });
});

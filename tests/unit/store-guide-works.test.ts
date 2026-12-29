import { describe, expect, it } from "vitest";
import { cleanPlan } from "@/lib/store-guide/clean";
import { MAX_SHOT, MAX_SHOTS, MAX_WORK_TEXT } from "@/lib/store-guide/limits";
import { localPlan } from "@/lib/store-guide/local";
import { shotsFor } from "@/lib/store-guide/shots";
import type { GuidePlan, GuideStore, GuideTalk } from "@/lib/store-guide/types";

const store = (over: Partial<GuideStore> = {}): GuideStore => ({ trade: "install", category: "Serviços", service: true, health: false, sellsVehicles: false, existing: [], existingIds: [], sections: [], ...over });
const STORY = "Faço cozinha planejada em mdf, com 30 dias de prazo. Fiz uma para um casal que cozinha junto";
const talk: GuideTalk = { story: STORY, turns: [] };
const work = (over: Record<string, unknown>, s = store(), story = STORY) => (cleanPlan({ ...talk, story }, s, { possible: true, lead: "works", items: [], works: [{ title: "Cozinha planejada", before_after: false, tip: "", ...over }] }) as GuidePlan).works[0];

describe("ideias de trabalho da IA", () => {
  it("fotos concretas e a legenda com o que a pessoa contou passam", () => {
    const shots = ["A cozinha inteira, vista da porta.", "a gaveta aberta, mostrando por dentro"];
    expect(work({ shots, text: "Cozinha planejada em mdf para um casal que cozinha junto. Prazo de 30 dias." })).toMatchObject({ shots: ["A cozinha inteira, vista da porta", "A gaveta aberta, mostrando por dentro"], text: "Cozinha planejada em mdf para um casal que cozinha junto. Prazo de 30 dias." });
  });
  it("na legenda, a frase com material, número, contato ou promessa que ela não disse sai", () => {
    for (const s of ["Bancada de granito preto.", "Pronta em 15 dias.", "Garantia de qualidade.", "Peça no (18) 99999-1234.", "Sai por R$ 5.000,00.", "Você vai vender mais."]) expect(work({ text: `Cozinha planejada em mdf. ${s}` }).text).toBe("Cozinha planejada em mdf.");
    expect(work({ text: "" }).text).toBe("");
    expect(work({}).text).toBe("");
  });
  it("no máximo três fotos, curtas, sem repetir; sem nenhuma boa, valem as do tipo de trabalho", () => {
    const w = work({ shots: ["A cozinha inteira", "a cozinha inteira", "A gaveta aberta", "Um puxador de perto", "O balcão visto de cima", "x".repeat(200), 5] });
    expect(w.shots).toEqual(["A cozinha inteira", "A gaveta aberta", "Um puxador de perto"]);
    for (const bad of [undefined, "texto", [], [5], ["www.exemplo.com.br"], ["boa"]]) expect(work({ shots: bad }).shots).toEqual(shotsFor("Cozinha planejada", { both: false, health: false }));
  });
  it("saúde: nem antes e depois, nem paciente", () => {
    const w = work({ before_after: true, shots: ["O paciente antes do tratamento", "A sala de atendimento arrumada"] }, store({ trade: "health", health: true }), "Sou dentista e atendo em consultório");
    expect(w).toMatchObject({ kind: "GALLERY", shots: ["A sala de atendimento arrumada"] });
  });
});

describe("fotos por tipo de trabalho", () => {
  const NAMES = ["Bolo de casamento", "Mesa de doces", "Decoração de festa", "Ensaio de fotos", "Guarda-roupa planejado", "Pintura de parede", "Reforma de banheiro", "Instalação de chuveiro", "Portão de correr", "Jardinagem", "Limpeza de sofá", "Polimento", "Unhas em gel", "Maquiagem para noiva", "Luzes", "Tatuagem", "Tosa", "Vestido sob medida", "Convite de aniversário", "Projeto de casa", "Bicicleta restaurada"];
  it.each(NAMES)("%s", (name) => {
    for (const both of [false, true])
      for (const health of [false, true]) {
        const shots = shotsFor(name, { both, health });
        expect(shots.length).toBeGreaterThanOrEqual(2);
        expect(shots.length).toBeLessThanOrEqual(MAX_SHOTS);
        expect(new Set(shots).size).toBe(shots.length);
        for (const s of shots) expect([s.length <= MAX_SHOT, /[—–.]$|R\$/.test(s)]).toEqual([true, false]);
        if (both && !health) expect(shots[0]).toMatch(/^Antes/);
        if (health) expect(shots.join(" ")).not.toMatch(/antes|depois|paciente/i);
      }
  });
  it("cada tipo tem as suas: a boleira não recebe foto de parede", () => {
    const all = NAMES.slice(0, -1).map((n) => shotsFor(n, { both: false, health: false }).join());
    expect(new Set(all).size).toBe(all.length);
  });
});

describe("trabalhos pelas regras locais", () => {
  const works = (story: string, over: Partial<GuideStore> = {}) => localPlan({ story, turns: [] }, store(over)).works;
  it("fotos do tipo de trabalho e legenda só com o que foi contado", () => {
    expect(works("Faço reforma de banheiro")).toMatchObject([{ kind: "BEFORE_AFTER", shots: [expect.stringMatching(/^Antes/), expect.any(String), expect.any(String)], text: "" }]);
    const [cake] = works("Faço bolo de casamento por encomenda com 10 dias de antecedência, de ninho e de morango", { trade: "sweets", service: false });
    expect(cake).toMatchObject({ title: "Bolo de casamento", kind: "GALLERY" });
    expect(cake.text.length).toBeLessThanOrEqual(MAX_WORK_TEXT);
    expect(cake.text).not.toMatch(/R\$|[—–]/);
  });
});

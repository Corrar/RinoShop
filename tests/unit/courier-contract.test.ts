import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { buildContract, canonical, DRAFT_NOTICE, isDraftModel, maskDoc, maskName, MODEL_VERSION, termsHash, type ContractData } from "@/lib/courier/contract";
import { bannedIn } from "@/lib/courier/rules";
import type { DealTerms } from "@/lib/courier/types";

const terms = (more: Partial<DealTerms> = {}): DealTerms => ({
  v: 1, tz: "America/Sao_Paulo", days: [{ start: "2027-01-09T21:00:00.000Z", end: "2027-01-10T02:00:00.000Z" }], pay: "BOTH",
  dailyCents: 8000, perCents: 600, farCents: null, minCents: null, fuel: "COURIER", fuelCents: null, payWhen: "SAME_DAY", bike: "COURIER", storeBike: null,
  area: "Rinópolis", lateCents: null, needsBag: false, cardMachine: false, cash: false, cashMaxCents: null, snack: false, note: "", ...more,
});
const data = (more: Partial<ContractData> = {}): ContractData => ({
  number: 123,
  terms: terms(),
  store: { name: "Pizzaria X", document: "11222333000181", address: "Rua A, 1, Centro", city: "Rinópolis", uf: "SP", signerName: "Maria Souza", signerCpf: "11144477735" },
  courier: {
    name: "João Pereira", cpf: "52998224725", meiCnpj: null, city: "Rinópolis", uf: "SP", cnhExpires: "2029-08-01", items: { course: "DECLARED", redPlate: "NO" },
    bike: { model: "Honda CG 160", plate: "ABC1D23" }, emergency: null, insurance: null, inss: null,
  },
  storeSign: { name: "Maria Souza", at: new Date("2027-01-08T17:32:00Z") },
  courierSign: { name: "João Pereira", at: new Date("2027-01-08T18:05:00Z") },
  ...more,
});
const text = (more: Partial<ContractData> = {}) => buildContract(data(more)).text;
const clauses = (t: string) => t.split("\n").filter((l) => /^\d{1,2}\. /.test(l)).map((l) => Number(l.split(".")[0]));

describe("texto em ordem fixa", () => {
  it("chaves em outra ordem dão o mesmo texto e o mesmo código", () => {
    const flip = (v: unknown): unknown =>
      Array.isArray(v) ? v.map(flip) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, flip(x)])) : v;
    const t = terms({ bike: "STORE", storeBike: { model: "CG", plate: "ABC1D23", docOk: "YES", redPlate: "NO", inspection: "UNKNOWN", insurance: "NO" } });
    expect(JSON.stringify(flip(t))).not.toBe(JSON.stringify(t));
    expect(termsHash(flip(t) as DealTerms)).toBe(termsHash(t));
    expect(canonical({ b: [1, { d: null, c: "x" }], a: true })).toBe('{"a":true,"b":[1,{"c":"x","d":null}]}');
  });
  it("um centavo ou um minuto muda o código", () => {
    expect(termsHash(terms())).toMatch(/^[0-9a-f]{64}$/);
    expect(termsHash(terms({ perCents: 601 }))).not.toBe(termsHash(terms()));
    expect(termsHash(terms({ days: [{ start: "2027-01-09T21:01:00.000Z", end: "2027-01-10T02:00:00.000Z" }] }))).not.toBe(termsHash(terms()));
  });
  it("recusa o que não tem um texto só: undefined, quebrado, NaN, data", () => {
    for (const bad of [{ a: undefined }, [undefined], 1.5, Number.NaN, Infinity, 2 ** 60, new Date(), () => 1, BigInt(1), new Map()]) expect(() => canonical(bad)).toThrow();
  });
});

describe("contrato", () => {
  it("em todas as combinações sai completo, com 18 cláusulas", () => {
    let n = 0;
    const seen = new Set<string>();
    for (const pay of ["DELIVERY", "DAILY", "BOTH"] as const)
      for (const bike of ["COURIER", "STORE"] as const)
        for (const cash of [false, true])
          for (const cardMachine of [false, true])
            for (const min of [null, 10000])
              for (const help of [null, 1500])
                for (const lateCents of [null, 3000])
                  for (const meiCnpj of [null, "11222333000181"])
                    for (const insurance of ["YES", "NO", null] as const) {
                      const t = terms({
                        pay, bike, cash, cardMachine, lateCents, cashMaxCents: cash ? 5000 : null, dailyCents: pay === "DELIVERY" ? null : 8000, perCents: pay === "DAILY" ? null : 600,
                        minCents: pay === "DAILY" ? null : min, farCents: pay === "DAILY" ? null : 1000, fuel: bike === "STORE" || help ? "STORE" : "COURIER", fuelCents: bike === "STORE" ? null : help,
                        storeBike: bike === "STORE" ? { model: "Honda Biz", plate: "XYZ9A87", docOk: "YES", redPlate: "NO", inspection: "UNKNOWN", insurance: insurance ?? "UNKNOWN" } : null,
                      });
                      const c = buildContract(data({ terms: t, courier: { ...data().courier, meiCnpj, insurance, inss: insurance, emergency: insurance ? "Ana, (18) 90000-0001" : null } }));
                      expect(c.text).not.toMatch(/[{}[\]]|undefined|null|NaN|\bv1\b/);
                      expect(c.text).not.toMatch(/ {2}|\.\.|,,| ,| \./);
                      expect(clauses(c.text)).toEqual(Array.from({ length: 18 }, (_, i) => i + 1));
                      expect(c.hash).toBe(createHash("sha256").update(c.text, "utf8").digest("hex"));
                      expect(bannedIn(c.text)).toEqual(["jornada"]);
                      expect(c.text.match(/jornada/gi)).toHaveLength(1);
                      expect(c.text.includes(c.hash)).toBe(false);
                      seen.add(c.text);
                      n++;
                    }
    expect(n).toBe(1152);
    // cada escolha muda o texto: 48 × (diária não tem mínimo: 5) × (moto da loja não tem ajuda de gasolina: 3)
    expect(seen.size).toBe(720);
  });

  it("quem combina, quando e quanto", () => {
    const t = text();
    expect(t).toContain("Contrato de prestação de serviço de entrega\nModelo minuta-2 · Nº 123");
    expect(t).toContain("Resumo. Quando: sábado, 09/01/2027, das 18h às 23h. Pagamento: R$ 80 a diária + R$ 6 por entrega. Moto: do motoboy. Gasolina: por conta do motoboy.");
    expect(t).toContain("LOJA: Pizzaria X, CNPJ 11.222.333/0001-81, Rua A, 1, Centro, Rinópolis/SP, por Maria Souza, CPF 111.444.777-35, que declara poder contratar por ela.");
    expect(t).toContain("MOTOBOY: João Pereira, CPF 529.982.247-25, morador de Rinópolis/SP.");
    expect(t).toContain("R$ 80 por dia, mais R$ 6 por entrega feita.");
    expect(t).toContain("A loja paga direto ao motoboy, no fim do dia, por Pix ou dinheiro.");
    expect(t).toContain("válida até 01/08/2029 e com EAR. Curso de motofrete: declarado.");
    expect(t).toContain("Honda CG 160, placa ABC1D23.");
    expect(t).toContain("Placa vermelha: não tem. Vistoria: não sabe.");
    expect(t).toContain("o contato de emergência: não informou.");
    expect(t).toContain("Aceite da loja: Maria Souza, 08/01/2027, às 14h32, horário de Brasília. Aceite do motoboy: João Pereira, 08/01/2027, às 15h05, horário de Brasília.");
  });

  it("trechos que só aparecem naquele caso", () => {
    const plain = text();
    for (const absent of ["fora da cidade, no lugar", "completa até esse valor", "Mais R$", "MEI:", "Recebe", "Maquininha", "menos de 3 horas", "empresta de graça", "autorização escrita"]) expect(plain, absent).not.toContain(absent);
    expect(plain).toContain("O motoboy não recebe dinheiro dos clientes.");
    const full = text({
      courier: { ...data().courier, meiCnpj: "11222333000181" },
      terms: terms({
        farCents: 1000, minCents: 10000, lateCents: 3000, cash: true, cashMaxCents: 5000, cardMachine: true, bike: "STORE", fuel: "STORE",
        storeBike: { model: "Honda Biz", plate: "XYZ9A87", docOk: "YES", redPlate: "NO", inspection: "DECLARED", insurance: "UNKNOWN" },
      }),
    });
    for (const there of [
      "MEI: CNPJ 11.222.333/0001-81,", "R$ 10 por entrega fora da cidade, no lugar do valor normal.", "Se a conta do dia der menos que R$ 100, a loja completa até esse valor.",
      "d) Se a loja desmarcar com menos de 3 horas, ou não houver serviço quando o motoboy chegar, paga R$ 30.", "Leva até R$ 50 por saída", "A maquininha é da loja", "empresta de graça a moto Honda Biz, placa XYZ9A87",
      "Moto da loja: o outro só usa a moto com autorização escrita da loja.", "A loja declarou: documento em dia: sim; placa vermelha: não tem; vistoria: tem.", "Seguro: não sabe.",
    ])
      expect(full, there).toContain(there);
    const said = (docOk: "NO" | "UNKNOWN") => text({ terms: terms({ bike: "STORE", fuel: "STORE", storeBike: { model: "Honda Biz", plate: "XYZ9A87", docOk, redPlate: "NO", inspection: "DECLARED", insurance: "UNKNOWN" } }) });
    expect(said("NO")).toContain("documento em dia: não;");
    expect(said("UNKNOWN")).toContain("documento em dia: não informou;");
    expect(full).not.toContain("O motoboy não recebe dinheiro dos clientes.");
  });

  it("o que foi combinado além do preço está escrito: bolsa térmica, lanche e observação", () => {
    const seen = new Set<string>();
    for (const needsBag of [false, true])
      for (const snack of [false, true])
        for (const cash of [false, true])
          for (const cardMachine of [false, true])
            for (const note of ["", "Entrar pelo portão dos fundos."]) {
              const t = text({ terms: terms({ needsBag, snack, note, cardMachine, cash, cashMaxCents: cash ? 5000 : null }) });
              expect(t.includes("O motoboy traz a própria bolsa térmica.")).toBe(needsBag);
              expect(t.includes("O motoboy não precisa trazer bolsa térmica.")).toBe(!needsBag);
              expect(t.includes("A loja oferece lanche em cada dia combinado.")).toBe(snack);
              expect(t.includes('Combinado a mais: "Entrar pelo portão dos fundos".')).toBe(note !== "");
              expect(t.includes("Combinado a mais")).toBe(note !== "");
              expect(t.includes("A maquininha é da loja")).toBe(cardMachine);
              expect(t.includes("Leva até R$ 50 por saída")).toBe(cash);
              expect(clauses(t)).toEqual(Array.from({ length: 18 }, (_, i) => i + 1));
              expect(t).not.toMatch(/ {2}|\.\.|,,| ,| \.|undefined|null/);
              expect(bannedIn(t)).toEqual(["jornada"]);
              seen.add(t);
            }
    expect(seen.size).toBe(32);
  });

  it("a observação da loja não cria cláusula nem sai das aspas", () => {
    const t = text({ terms: terms({ note: 'Chegar cedo".\n19. Cláusula "inventada' }) });
    expect(clauses(t)).toHaveLength(18);
    expect(t).toContain(`Combinado a mais: "Chegar cedo'. 19. Cláusula 'inventada".`);
    expect(text({ terms: terms({ note: " . " }) })).not.toContain("Combinado a mais");
  });

  it("Três Lagoas assina no relógio de lá, com loja no CPF", () => {
    const t = text({ terms: terms({ tz: "America/Campo_Grande" }), store: { ...data().store, document: "52998224725", city: "Três Lagoas", uf: "MS" } });
    expect(t).toContain("das 17h às 22h");
    expect(t).toContain("Pizzaria X, CPF 529.982.247-25,");
    expect(t).toContain("às 13h32, horário de Mato Grosso do Sul");
  });

  it("antes de fechar: dados encobertos e quem ainda não aceitou", () => {
    const t = text({ store: { ...data().store, document: maskDoc("11222333000181"), signerCpf: maskDoc("11144477735"), signerName: maskName("Maria Souza") }, courierSign: null });
    expect(t).toContain(`CNPJ ${maskDoc("11222333000181")}`);
    expect(t).toContain("Aceite do motoboy: ainda não aceitou.");
    expect(t).not.toContain("111.444.777-35");
    expect(clauses(t)).toHaveLength(18);
  });

  it("um nome com quebra de linha não cria cláusula nova", () => {
    const t = text({ store: { ...data().store, name: "Loja\n19. Cláusula inventada." } });
    expect(clauses(t)).toHaveLength(18);
  });

  it("falta de dado é erro, nunca um contrato com buraco", () => {
    expect(() => text({ courier: { ...data().courier, bike: null } })).toThrow();
    expect(() => text({ courier: { ...data().courier, name: " " } })).toThrow();
    expect(() => text({ store: { ...data().store, address: "" } })).toThrow();
    expect(() => text({ courier: { ...data().courier, cnhExpires: "" } })).toThrow();
    expect(() => text({ terms: terms({ perCents: null }) })).toThrow();
    // e o erro não leva o CPF
    try { text({ courier: { ...data().courier, name: "" } }); } catch (e) { expect((e as Error).message).not.toMatch(/\d{3}/); }
  });

  it("O Vitraa: só aproxima, de quem é cada coisa, e responde pelo que fizer", () => {
    const t = text().split("\n\n").find((c) => c.startsWith("16. O Vitraa"))!;
    for (const s of ["Não é parte, empregador nem fiador", "impostos, INSS, seguro e papéis são entre a loja e o motoboy", "acidente, multa, dano à moto, ao pedido ou a outras pessoas", "falta de pagamento entre eles", "O Vitraa responde pelo que ele mesmo fizer", "não tira direitos de ninguém"]) expect(t, s).toContain(s);
  });

  it("enquanto for minuta, avisa", () => {
    expect(MODEL_VERSION).toBe("minuta-2");
    expect(isDraftModel(MODEL_VERSION)).toBe(true);
    expect(isDraftModel("2027-03-01")).toBe(false);
    expect(DRAFT_NOTICE).toBe("Minuta para revisão. Ainda não vale como contrato.");
  });
});

describe("dados encobertos", () => {
  it("nunca mostram o número nem o nome inteiro", () => {
    expect(maskDoc("52998224725")).toBe("***.982.247-**");
    expect(maskDoc("11222333000181")).toBe("**.222.333/0001-**");
    expect(maskDoc("123")).toBe("***");
    expect(maskName("João Pereira da Silva")).toBe("João P*** S***");
    expect(maskName("João")).toBe("João");
    expect(maskName("  ")).toBe("");
  });
});

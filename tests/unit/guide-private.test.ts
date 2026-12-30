/** Dado de paciente nunca vai para a IA: o que sai do texto em toda loja e quando a IA nem é chamada. Gente inventada. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { handleGuide, type GuideDeps } from "@/lib/store-guide/handle";
import { cleanTalk, noContact, speaksOfPerson, staysHere, strange } from "@/lib/store-guide/private";
import { localReply } from "@/lib/store-guide/local";
import { PACKS } from "@/lib/trade-packs";
import type { GuideReply, GuideStore, GuideTalk } from "@/lib/store-guide/types";

const NUTRI: GuideStore = { trade: "health", category: "Saúde", pack: "nutri", service: true, health: true, discreet: true, clients: true, sellsVehicles: false, existing: ["Consulta"], existingIds: ["c1"], sections: [] };
const FISIO: GuideStore = { ...NUTRI, pack: "fisio", clients: false, existing: [], existingIds: [] };
const DOCES: GuideStore = { trade: "sweets", category: "Doces", service: false, health: false, sellsVehicles: false, existing: [], existingIds: [], sections: [] };
const asked: GuideTalk[] = [];
const deps = (store: GuideStore, over: Partial<GuideDeps> = {}): GuideDeps => ({
  enabled: () => true, active: async () => true, tries: async () => true, shop: async () => store, deeds: async () => null, limit: async () => true, back: async () => {},
  ask: async (talk) => (asked.push(talk), null),
  clean: () => null,
  local: localReply,
  ...over,
});
const send = async (store: GuideStore, talk: Partial<GuideTalk>, over?: Partial<GuideDeps>) => {
  asked.length = 0;
  const r = await handleGuide({ id: "u1", role: "MERCHANT" }, { length: 500, read: async () => ({ turns: [], ...talk }) }, deps(store, over));
  return r.json as GuideReply;
};
afterEach(() => void vi.restoreAllMocks());

describe("telefone, e-mail, CPF e endereço saem do texto em toda loja", () => {
  it.each([
    ["Faço bolo, me chama no 18 99777-1234 ou (18) 3551-2020", /99777|1234|3551|2020/],
    ["Vendo doce, email joana.doces@exemplo.com.br", /joana|@|exemplo/],
    ["Entrega para CPF 123.456.789-09 e 98765432100", /123|789|987/],
    ["Faço marmita, retirar na Rua das Acácias, 450, apto 12, bairro Jardim Novo", /Acácias|450|apto|Jardim Novo/],
    ["retira na rua jose bonifacio 77 casa 2 e pago pix", /bonifacio|77|casa 2/],
    ["Av. Brasil 1200 é onde fica a loja", /Brasil|1200/],
    ["whats 5518997771234", /\d/],
    ["Consultório na R. Quinze de Novembro 300, sala 4", /Quinze|300|sala/],
    ["Travessa Santa Luzia nº 12", /Luzia|12/],
    ["fica na rua 7 de setembro 1511", /setembro|1511/],
    ["atendo na avenida paulista", /paulista/],
    ["meu cep 17730-000 e meu site www.exemplo.com.br/doces", /17730|exemplo/],
  ])("%s", (text, gone) => expect(noContact(text)).not.toMatch(gone));

  it.each([
    "Fatia de bolo 12,90, bolo inteiro 1200 e mesa de festa 15000",
    "casamento 2500 formatura 1800 ensaio 350",
    "rua das Flores, 100 e bolo a 20 reais".replace("rua das Flores, 100 e ", ""),
    "pacotes 1000 1500 2000 2500",
    "consulta 200 1h, retorno 1500.00",
    "Pastel de rua a 8 reais, tênis de rua 199",
    "Entrego no bairro centro por 5 e na vila por 8",
    "limpeza de apartamento 150 e casa 200",
    "Vendo na rua do mercado a 8 reais",
    "carro 2019 por 45000 ou 46500",
    "Acompanhamento 3 meses 450, 6 meses 800",
  ])("o que é da loja fica: %s", (text) => {
    for (const n of text.match(/\d[\d.,]*\d|\d/g) ?? []) expect(noContact(text)).toContain(n);
  });

  it("o item do cadastro continua sendo lido depois do corte", () => {
    const text = "Quero cadastrar: Bolo de festa. Leva 1h30. Custa R$ 120,00. Peça pelo 18 99777-1234\nfaço por kg";
    expect(noContact(text)).toMatch(/^Quero cadastrar: Bolo de festa\. Leva 1h30\. Custa R\$ 120,00\. Peça pelo\s*\nfaço por kg$/);
  });

  it("vale para a história, a conversa, a sugestão e os trabalhos", () => {
    const talk: GuideTalk = {
      story: "Faço bolo, zap 18 99777-1234",
      turns: [{ question: "Entrega onde?", answer: "na Rua das Acácias, 450" }, { question: "", answer: "manda para ana@exemplo.com" }],
      before: { lead: "items", items: [{ name: "Bolo", description: "Pedidos no 18 99777-1234", section: "Doces", fix: { mode: "fixed", price: 1200 }, minutes: null, leadDays: null, on: true }], works: ["Festa da ana@exemplo.com"], steps: [] },
    };
    const text = JSON.stringify(cleanTalk(talk));
    expect(text).not.toMatch(/99777|Acácias|450"|exemplo/);
    expect(text).toContain("1200");
  });

  it("a IA recebe sem os dados, e quem confere usa o texto inteiro", async () => {
    const clean = vi.fn(() => null);
    await send(DOCES, { story: "Vendo fatia de bolo a 12 reais, chama no 18 99777-1234" }, { clean, ask: async (t) => (asked.push(t), { possible: true }) });
    expect(asked).toHaveLength(1);
    expect(asked[0].story).toBe("Vendo fatia de bolo a 12 reais, chama no");
    expect(clean).toHaveBeenCalled();
  });
});

const PERSON = [
  "Maria está com 82 kg e diabetes",
  "a joana emagreceu 3 quilos esse mês",
  "minha paciente tem pressão alta, o que eu coloco?",
  "o paciente do dia 5 faltou",
  "uma cliente minha descobriu intolerância a lactose",
  "Dona Lurdes pesa 74,5 e tem 1,60 m",
  "exame dela deu glicemia 180",
  "atendi uma mulher de 45 anos com hipertensão",
  "A Jucilene engordou",
  "seu Geraldo está com dor no joelho",
  "colesterol 240 e triglicérides alto, monta um plano",
  "paciente Carla, 32 anos, quer perder peso",
  "o filho da Ana é autista",
  "anota aí: Pedro, IMC 31",
  "o marido dela tem gota",
  "ele tem 82kg",
  "ela é vegana e tem 34 anos",
  "hemoglobina glicada 9,1",
  "peso 82 altura 1,65",
  "Jussara, 45 anos, diabética",
  "o joãozinho tem alergia a camarão",
  "dona zuleica quer remarcar",
  "ficha da cleonice: colesterol alto",
  "a consulta da Cleonice foi ontem",
  "o Deivison melhorou da gastrite",
];
const SHOP = [
  "Sou nutricionista, consulta 200 e retorno 100",
  "Sou a Ana, nutricionista, consulta online 180",
  "Atendo diabetes, obesidade e gestantes, consulta 200",
  "Faço fisioterapia para dor lombar e hérnia de disco, sessão 90",
  "Como cobro por mês?",
  "como cadastro um paciente?",
  "Como faço o paciente marcar horário?",
  "consulta para criança até 10 anos 150",
  "tenho 10 anos de experiência com atletas",
  "Bioimpedância 60 e avaliação física 100",
  "acompanhamento de 3 meses 450",
  "monta minha lista de consultas",
  "meu horário é das 9 às 18",
  "Sou a doutora Marina e atendo gestantes",
  "como envio o relatório ao paciente?",
  "o paciente pode pagar no pix?",
  "faço dieta para hipertensos e diabéticos por 200",
  "programa perca 5 kg em 30 dias por 300",
  "terapia de casal 250 e terapia individual 150",
  "atendo quem tem fibromialgia e hérnia",
  "pilates para dor na coluna 200 por mês",
  "sou dona de uma clínica de estética",
  "Sou nutricionista, 10 anos de experiência, consulta 200",
  "avaliação de criança 120, adulto 150",
  "Atendo pacientes com ansiedade e depressão, sessão 150",
];
/** curtas, abreviadas ou com nome que nenhuma lista tem: o jeito de quem anota no celular */
const NOTES = [
  "jucilene diabetica quer dieta",
  "zulmira com sop e resistencia a insulina",
  "a zulmira é celiaca",
  "a zulmira fez bariatrica",
  "ozempic pra zulmira",
  "zulmira 16/03/1975 consulta",
  "cleonice remarcou pra sexta",
  "retorno da zulmira dia 5",
  "marcar zulmira sexta 10h",
  "pct 45a DM2 HAS quer emagrecer",
  "pcte femin 32 anos gestante",
  "82kg 1,65m 45 anos",
  "bebe 8 meses 9kg alergia ao leite",
  "deusdete toma metformina",
  "lupus e gastrite, orozimbo",
  "consulta do valdomiro amanha 9h",
  "genoveva pré diabetica",
  "masc 52a HAS",
  "nasc 03/07/1981 hipertensa",
  "dieta pra ivonete sem lactose",
  "clodoaldo faltou hoje",
  "1,72m 96kg quer emagrecer",
];
/** só o nome, sem mais nada que diga que é de alguém: na dúvida, fica nas regras */
const MAYBE = ["zulmira 200", "zulmira quer mais tarde", "falar com a dorvalina", "orozimbo plano alimentar"];

describe("loja de saúde: frase que fala de uma pessoa não chama a IA", () => {
  it.each(NOTES)("anotação de um paciente, na história e na resposta: %s", async (note) => {
    expect(speaksOfPerson(note)).toBe(true);
    await send(NUTRI, { story: note });
    expect(asked).toHaveLength(0);
    await send(NUTRI, { story: "Sou nutricionista, consulta 200 e retorno 100", turns: [{ question: "Você atende em casa?", answer: note }] });
    expect(asked).toHaveLength(0);
  });
  it.each(MAYBE)("palavra que não é da loja pode ser um nome: %s", async (story) => {
    await send(NUTRI, { story });
    expect(asked).toHaveLength(0);
  });
  it("o e-mail e o endereço da própria loja saem antes da conferência, e não seguram a frase", () => {
    const talk = (story: string): GuideTalk => ({ story, turns: [] });
    expect(staysHere(talk("Faço consulta e plano alimentar, meu e-mail é fulana.exemplo@teste.com e atendo na Rua das Acácias, 77"), [])).toBe(false);
    // o contato junto de um nome continua não passando
    expect(staysHere(talk("a consulta da Jucilene fica no e-mail fulana.exemplo@teste.com"), [])).toBe(true);
  });
  it("a loja ensina as palavras dela, e um nome conhecido não passa por estar num item", async () => {
    await send(NUTRI, { story: "atendo com método Zaya e quero crescer" });
    expect(asked).toHaveLength(0);
    await send({ ...NUTRI, existing: ["Consulta Método Zaya"], existingIds: ["c1"] }, { story: "atendo com método Zaya e quero crescer" });
    expect(asked).toHaveLength(1);
    await send({ ...NUTRI, existing: ["Plano da Joana"], existingIds: ["c1"] }, { story: "a joana quer mudar o plano" });
    expect(asked).toHaveLength(0);
  });
  it.each(SHOP.filter((s) => !/^(?:como|onde|monta)|^o paciente/i.test(s)))("o que é da loja continua indo: %s", async (story) => {
    await send(FISIO, { story });
    expect(asked, strange(story).join(" ")).toHaveLength(1);
  });
  it.each([
    "Sou nutricionista clínica e esportiva em Adamantina, atendo presencial e online, consulta 250 e retorno 120",
    "Quero vender acompanhamento mensal com bioimpedância e plano alimentar personalizado, por onde começo?",
    "Faço pilates, RPG e liberação miofascial. Sessão de 50 minutos por 90 reais e pacote com 10 por 800",
    "Sou psicóloga, trabalho com TCC, terapia de casal e orientação vocacional para adolescentes, 180 a sessão",
    "Preciso de ideias para divulgar meu consultório no instagram e aumentar meu faturamento",
    "Atendo gestantes, crianças e idosos com diabetes, hipertensão e SOP",
    "consutla 200 e reotrno 100, atendo de segunda a sexta",
  ])("história comum de loja de saúde não tem palavra estranha: %s", (story) => {
    expect(strange(story)).toEqual([]);
    expect(speaksOfPerson(story)).toBe(false);
  });
  it("a história e os serviços das profissões de saúde usam só palavra conhecida", () => {
    const health = Object.values(PACKS).filter((p) => ["nutri", "psico", "fisio", "dentist", "fono", "ocupacional", "cuidadora", "massagem", "podologia", "estetica", "personal"].includes(p.id));
    expect(health).toHaveLength(11);
    expect(health.flatMap((p) => [p.story, ...p.services.flatMap((s) => [s.name, s.description ?? ""])].flatMap((t) => strange(t)))).toEqual([]);
  });
  it.each("zulmira cleonice jucilene deivison jussara deusdete orozimbo valdomiro genoveva ivonete clodoaldo dorvalina ademir aderbal adalgisa agnaldo ailton alcides almir altair anselmo arlete arlindo armando aurora clarice claudete clemente conceicao creusa dalva damiao dirce divino djalma edgar edileusa edmar elias eloa emerson erasmo euclides eunice expedito fatima firmino francineide genivaldo gilmar gilson glaucia glória hilda horacio ilda inacio iracema isaura ismael ivete izaura jacira jandira janaina jefferson joelma josue jurandir keila lazaro leonor lindomar lourival luzia madalena magali marilene marilda marilza marinalva maristela matias maximiliano moacir nadir nair nelson neuza nilda nilza noemi norma olga oscar osmar otilia pietra quiteria railda rosalina rosemary ruth salete selma serafim severino shirley silvio sirlei suelen telma ubirajara valdemar valmir valter vilma waldemar walter wanderley zenaide zeferino zilma silva santos souza oliveira pereira rodrigues almeida nascimento".split(" "))("nome fora da lista é estranho: %s", (name) => {
    expect(strange(name)).toEqual([name.normalize("NFD").replace(/\p{M}/gu, "")]);
  });
  it.each(PERSON)("é de uma pessoa: %s", async (story) => {
    expect(speaksOfPerson(story)).toBe(true);
    await send(NUTRI, { story });
    expect(asked).toHaveLength(0);
    // na loja que não é de saúde nada muda
    await send(DOCES, { story: `Vendo bolo. ${story}` });
    expect(asked).toHaveLength(1);
  });
  it.each(SHOP)("é da loja: %s", (story) => expect(speaksOfPerson(story)).toBe(false));

  it("vale no meio da conversa, na resposta a uma pergunta, no nome do item e no trabalho", async () => {
    const story = "Sou nutricionista, consulta 200 e retorno 100";
    const item = { name: "Consulta", description: "", section: "", fix: { mode: "fixed" as const, price: 20000 }, minutes: null, leadDays: null, on: true };
    const before = { lead: "items" as const, items: [item], works: [], steps: [] };
    await send(NUTRI, { story, turns: [{ question: "", answer: "a Maria está com diabetes" }], before });
    await send(NUTRI, { story, turns: [{ question: "Você atende em casa?", answer: "só a paciente Carla, que tem 82 kg" }], before });
    expect(asked).toHaveLength(0);
    await send(NUTRI, { story, turns: [{ question: "", answer: "deixa mais curto" }], before: { ...before, items: [{ ...item, description: "Plano da Maria, que está com 82 kg" }] } });
    expect(asked).toHaveLength(0);
    await send(NUTRI, { story, turns: [{ question: "", answer: "deixa mais curto" }], before: { ...before, works: ["Emagrecimento da Maria"] } });
    expect(asked).toHaveLength(0);
    await send(NUTRI, { story, turns: [{ question: "", answer: "deixa mais curto" }], before });
    expect(asked).toHaveLength(1);
  });

  it("ficha: aponta para Pacientes, sem virar item", async () => {
    for (const story of ["Maria está com 82 kg e diabetes", "anota aí: Pedro, IMC 31", "minha paciente tem pressão alta, onde eu escrevo?"]) {
      const r = await send(NUTRI, { story });
      expect(r).toMatchObject({ answer: expect.stringContaining("Pacientes"), topics: ["paciente-novo"], source: "rules" });
      expect(JSON.stringify(r)).not.toMatch(/Maria|Pedro|82|31/);
    }
  });
  it("sem a área de pacientes não aponta para uma tela que ela não tem", async () => {
    const r = await send(FISIO, { story: "seu Geraldo está com dor no joelho" });
    expect(r).toMatchObject({ topics: [], source: "rules", support: false });
    expect("answer" in r && r.answer).toMatch(/Não escreva dados de pacientes aqui/);
    expect("answer" in r && r.answer).not.toMatch(/em Pacientes/);
  });
  it("pergunta com assunto certo continua respondida pelas regras", async () => {
    const r = await send(NUTRI, { story: "minha paciente quer remarcar, como faço para bloquear horário?" });
    expect(asked).toHaveLength(0);
    expect(r).toMatchObject({ topics: expect.arrayContaining(["folga"]) });
  });

  it("nada do que ela escreveu vai para o registro", async () => {
    const logs = (["error", "warn", "log", "info"] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => {}));
    await send(NUTRI, { story: "Maria está com 82 kg e diabetes" }, { deeds: async () => { throw new Error("Maria está com 82 kg"); } });
    await send(DOCES, { story: "Faço bolo da Maria, 18 99777-1234" }, { ask: async (t) => { throw new Error(t.story); } });
    expect(JSON.stringify(logs.flatMap((l) => l.mock.calls))).not.toMatch(/Maria|82|99777/);
  });
});

describe("as regras respondem à área de pacientes sem virar item", () => {
  const ask = (store: GuideStore, story: string) => localReply({ story, turns: [] }, store);
  it.each([
    ["como faço a avaliação do paciente?", "paciente-novo"],
    ["o paciente marca sozinho?", "agenda"],
    ["quero cadastrar um paciente", "paciente-novo"],
    ["como mando o relatório?", "paciente-relatorio"],
    ["quem está para voltar?", "paciente-volta"],
    ["como marco as próximas?", "paciente-proximas"],
    ["como peço pro paciente preencher?", "paciente-preencher"],
  ])("%s → %s", (story, id) => {
    const r = ask({ ...NUTRI, month: { course: false, monthly: true } }, story);
    expect(r).toMatchObject({ answer: expect.stringMatching(/.{60}/), topics: expect.arrayContaining([id]) });
    expect("topics" in r && r.topics[0]).toBe(id);
  });
  it("sem a área, a resposta não manda abrir Pacientes", () => {
    for (const q of ["como cadastro um paciente?", "como mando o relatório ao paciente?", "quem está para voltar?"]) expect(JSON.stringify(ask(FISIO, q)), q).not.toMatch(/em Pacientes|Abra Pacientes|paciente-/);
  });
  it("a escola ouve “Por mês (curso)”, a nutricionista ouve “Por mês”", () => {
    const school: GuideStore = { ...DOCES, trade: "other", category: "Educação", pack: "idiomas", service: true, month: { course: true, monthly: false } };
    for (const q of ["Como cobro por mês?", "como vendo acompanhamento de 3 meses?"]) {
      expect(ask(school, q)).toMatchObject({ topics: ["curso"], answer: expect.stringContaining("“Por mês (curso)”") });
      expect(ask({ ...NUTRI, month: { course: false, monthly: true } }, q)).toMatchObject({ topics: ["por-mes"], answer: expect.stringContaining("“Por mês”") });
    }
    // o passo do curso também só aparece para quem tem esse jeito no cadastro
    const steps = (s: GuideStore) => { const r = ask(s, "Dou aula de inglês em turma, mensalidade 150"); return "steps" in r ? { lead: r.lead, steps: r.steps.map((x) => x.id), advice: r.advice } : null; };
    expect(steps(school)).toMatchObject({ lead: "course", steps: ["course"], advice: expect.not.stringContaining("Não achei") });
    expect(steps({ ...school, pack: null, month: { course: false, monthly: true } })?.steps).not.toContain("course");
  });
});

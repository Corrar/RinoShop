/** Pesquisa de ramo do cadastro: beleza (unhas, cílios…) e ensino (cursos, aulas), e o ramo de serviço que a loja recebe depois. */
import { describe, expect, it } from "vitest";
import { nicheView } from "@/components/painel/niche-search-box";
import { isTeachingNiche, kindTyping, searchNiches, type KindHint, type NicheCategory } from "@/lib/niche-search";
import { readyKind, readyMenus, readyProduct } from "@/lib/ready-items";
import { guessServiceKind, serviceMenu, storeServiceKind } from "@/lib/service-kinds";

const cats: NicheCategory[] = [
  { id: "c-doces", slug: "acai-e-doces", name: "Açaí e Doces", keywords: "acai,açaí,sorvete,doce,bolo,sobremesa,milkshake,confeitaria,chocolate" },
  { id: "c-merc", slug: "mercados", name: "Mercados", keywords: "mercado,supermercado,mercearia,hortifruti,verdura,fruta,acougue,açougue,carne,bebida" },
  { id: "c-pad", slug: "padarias", name: "Padarias e Cafés", keywords: "pao,cafe,padaria,frios" },
  { id: "c-moda", slug: "moda", name: "Moda e Roupas", keywords: "roupa,roupas,vestuario,moda,boutique,infantil,fitness" },
  { id: "c-bel", slug: "beleza", name: "Beleza e Estética", keywords: "salao,salão,cabelo,cabeleireiro,barbearia,barba,manicure,unha,estetica,maquiagem,sobrancelha" },
  { id: "c-sau", slug: "saude", name: "Saúde", keywords: "clinica,clínica,medico,médico,dentista,odonto,fisioterapia,psicologo,laboratorio,exame,otica,ótica" },
  { id: "c-ele", slug: "eletronicos", name: "Celulares e Eletrônicos", keywords: "celular,informatica,computador,notebook" },
  { id: "c-auto", slug: "automotivo", name: "Automotivo", keywords: "mecanica,oficina,auto pecas,pneu,lava jato,moto" },
  { id: "c-serv", slug: "servicos", name: "Serviços", keywords: "servico,eletricista,encanador,contabilidade,grafica,chaveiro,costureira,frete,mudança" },
];
const search = (q: string) => searchNiches(q, cats);
const goes = (list: string[], id: string) => {
  for (const q of list) {
    const r = search(q);
    expect(r, q).toMatchObject({ status: "match" });
    expect(r.status === "match" && r.ids[0], q).toBe(id);
  }
};
const note = (q: string) => nicheView(q, search(q), undefined, cats).note;

describe("beleza e saúde", () => {
  it("unhas, cílios, sobrancelha e depilação levam a Beleza", () => {
    goes(
      [
        "studio de unhas", "estudio de unhas", "Estúdio de Unhas", "studio unhas", "espaço de unhas", "esmalteria", "esmaltaria", "alongamento de unhas", "alongamento em gel", "unhas em gel", "unha em gel", "unhas de fibra",
        "nail", "nails", "nail studio", "nails designer", "nail designer", "manicure", "pedicure", "manicure e pedicure",
        "cilios", "cílios", "extensão de cílios", "alongamento de cílios", "lash", "lash designer", "lash studio", "studio de cílios", "design de sobrancelhas", "studio de sobrancelhas", "designer de sobrancelha",
        "micropigmentação", "micropigmentação de sobrancelha", "microblading", "depilação", "depilação a laser", "studio de beleza", "studio hair",
      ],
      "c-bel",
    );
  });
  it("podologia vai para Saúde", () => {
    goes(["podologia", "podólogo", "podóloga", "clínica de podologia", "unha encravada", "studio de pilates"], "c-sau");
    expect(note("podologia")).toBe("Podologia fica em Saúde.");
  });
  it("o aviso usa o nome certo, com acento, e sem o nome da dona", () => {
    expect(note("studio de unhas")).toBe("Studio de unhas fica em Beleza e Estética.");
    expect(note("studio de unhas da Ana")).toBe("Studio de unhas fica em Beleza e Estética.");
    expect(note("Ana Nails")).toBe("Estúdio de unhas fica em Beleza e Estética.");
    expect(note("extensao de cilios")).toBe("Extensão de cílios fica em Beleza e Estética.");
    expect(note("cilios")).toBe("Cílios fica em Beleza e Estética.");
    expect(note("esmaltaria")).toBe("Esmalteria fica em Beleza e Estética.");
    expect(note("alongamento da unha")).toBe("Alongamento da unha fica em Beleza e Estética.");
  });
  it("acha pelo miolo da frase", () => {
    goes(["studio de unhas da Ana", "esmalteria da Maria", "Ana Nails", "espaço unhas e cílios", "faço unhas em casa", "salão de cabelo e unhas", "produtos para unhas", "loja de esmaltes", "Studio Unhas & Cia"], "c-bel");
    expect(note("produtos para unhas")).toBe("Produtos para unhas fica em Beleza e Estética.");
  });
  it("não inventa: cunha, gel, gelo, studio e unha de bicho", () => {
    for (const q of ["cunha", "cunhas", "studio da Ana", "corte de unhas para cachorro", "fábrica de gelo", "gelo", "gelo em cubos"]) expect(search(q), q).not.toMatchObject({ ids: ["c-bel"] });
    expect(search("cunha").status).toBe("unknown");
    expect(search("gel")).not.toMatchObject({ ids: ["c-bel"] });
    // já era assim: "estúdio" sozinho não diz unha nem aula
    for (const q of ["studio", "estudio"]) expect(search(q), q).toMatchObject({ status: "other", name: "Estúdio de tatuagem" });
    expect(search("studio de tatuagem")).toMatchObject({ status: "other", name: "Estúdio de tatuagem" });
  });
});

describe("cursos e aulas", () => {
  const TEACH = [
    "escola de idiomas", "curso de idiomas", "aula de inglês", "aulas de inglês", "curso de inglês", "escola de inglês", "aulas de espanhol", "professora de inglês", "aula particular de inglês",
    "curso de informática", "escola de informática", "aula de violão", "aulas de violão e canto", "escola de música", "reforço escolar", "aula particular", "aulas particulares", "professor particular",
    "curso preparatório", "cursinho", "pré-vestibular", "autoescola", "auto escola", "aula de dança", "escola de dança", "studio de dança", "escola de ballet", "escola de natação", "aula de natação",
    "escolinha de futebol", "escola de futebol", "aula de karatê", "curso de manicure", "curso de fotografia", "cursos profissionalizantes", "curso online", "escola de idiomas da Ana",
  ];
  it("levam a Serviços e avisam a tela", () => {
    goes(TEACH, "c-serv");
    for (const q of TEACH) expect(isTeachingNiche(q), q).toBe(true);
  });
  it("nome certo no aviso", () => {
    expect(note("escola de ingles")).toBe("Escola de inglês fica em Serviços.");
    expect(note("aula de violao")).toBe("Aula de violão fica em Serviços.");
    expect(note("escola de idiomas da Ana")).toBe("Escola de idiomas fica em Serviços.");
    // no meio da digitação ainda não há o que repetir
    for (const q of ["aulas d", "aulas de"]) expect(note(q), q).toBe("Cursos fica em Serviços.");
  });
  it("escola sozinha, infantil ou particular continua em “Outro”", () => {
    for (const q of ["escola", "escolas", "escola infantil", "escola particular", "escola de educação infantil", "creche", "colégio", "escola da vila"]) {
      expect(search(q), q).toMatchObject({ status: "other", name: "Escola" });
    }
  });
  it("quem vende para escola não ensina, e o que só parece fica onde estava", () => {
    for (const q of ["material para curso de desenho", "livros para escola de inglês", "uniformes para escola de futebol", "escola de samba", "transporte escolar", "percurso", "comida japonesa", "loja de instrumentos musicais"]) expect(isTeachingNiche(q), q).toBe(false);
    expect(search("informática")).toMatchObject({ ids: ["c-ele"] });
    expect(search("comida japonesa")).not.toMatchObject({ ids: ["c-serv"] });
    expect(search("instrumentos musicais")).toMatchObject({ status: "other", name: "Instrumentos musicais" });
    expect(search("academia")).toMatchObject({ status: "other", name: "Academia" });
  });
});

describe("ramo com o nome da dona ou do bairro", () => {
  it("o nome do ramo vale; objeto não é dono", () => {
    expect(search("Padaria da Ana")).toMatchObject({ status: "match", ids: ["c-pad"], via: "Padaria" });
    expect(search("Barbearia do Zé")).toMatchObject({ status: "match", ids: ["c-bel"], via: "Barbearia" });
    expect(search("floricultura da Ana")).toMatchObject({ status: "other", name: "Floricultura" });
    for (const q of ["estética do carro", "elétrica da moto", "coisas da Ana", "loja da Ana"]) expect(search(q).status, q).toBe("unknown");
  });
});

describe("depois da escolha: o ramo do serviço", () => {
  const servicos = { categorySlug: "servicos" };
  it("escola não nasce como instalação e manutenção", () => {
    for (const name of ["Escola Exemplo", "Exemplo Idiomas", "Cursos Exemplo", "Autoescola Exemplo", "Aulas de violão Exemplo"]) expect(guessServiceKind({ ...servicos, name }), name).toBe("other");
    // o nome não diz, a pesquisa disse
    expect(guessServiceKind({ ...servicos, name: "Exemplo", hint: "other" })).toBe("other");
    expect(guessServiceKind({ ...servicos, name: "Exemplo" })).toBe("install");
    expect(guessServiceKind({ ...servicos, name: "Transporte para escola" })).toBe("install");
    expect(guessServiceKind({ ...servicos, name: "Elétrica Exemplo", description: "Curso de NR10 em dia" })).toBe("install");
    expect(guessServiceKind({ ...servicos, name: "Escola de fotografia Exemplo" })).toBe("other");
    expect(guessServiceKind({ ...servicos, name: "Ana Fotografia", hint: "other" })).toBe("photo");
  });
  it("a dica não muda as outras categorias, e o ramo já escolhido nunca é trocado", () => {
    for (const [slug, kind] of [["beleza", "beauty"], ["saude", "health"], ["pet", "pet"], ["automotivo", "auto"]] as const) expect(guessServiceKind({ categorySlug: slug, name: "Escola Exemplo", hint: "other" })).toBe(kind);
    expect(storeServiceKind({ ...servicos, serviceKind: "install", name: "Escola Exemplo" })).toBe("install");
    expect(readyKind({ categorySlug: "casa-e-construcao", name: "Escola Exemplo" })).toBe("install");
  });
  it("com Serviços marcado, a pesquisa liga e desliga foto e aula", () => {
    const type = (words: string[], hint: KindHint = "") => {
      let s = { q: "", hint, base: hint };
      for (const w of words) {
        s = kindTyping(s, "");
        for (let i = 1; i <= w.length; i++) s = kindTyping(s, w.slice(0, i));
      }
      return s.hint;
    };
    expect(type(["aula de inglês"])).toBe("other");
    expect(type(["fotografia"])).toBe("photo");
    expect(type(["fotografia", "curso de inglês"])).toBe("other");
    expect(type(["curso de inglês", "fotografia"])).toBe("photo");
    expect(type(["curso de inglês", "eletricista"])).toBe("");
    expect(type(["curso de inglês", "papelaria"])).toBe("other");
    expect(type([], "other")).toBe("other");
  });
});

describe("lista pronta de unhas, cílios e aulas", () => {
  const menu = (name: string, categorySlug = "beleza") => readyMenus({ categorySlug, name }).services!;
  it("unhas em todos os jeitos de escrever", () => {
    for (const n of ["Studio de Unhas", "Exemplo Nails", "Nail Designer Exemplo", "Esmalteria Exemplo", "Alongamento em gel"]) {
      expect(menu(n).title, n).toBe("Comece pelos serviços de unhas");
      expect(menu(n).rows.map((r) => r.name), n).toContain("Unha em gel");
      expect(menu(n).rows.map((r) => r.name).join(), n).not.toMatch(/corte|barba/i);
    }
    expect(menu("Salão de cabelo e unhas").title).toBe("Comece pelos serviços do salão");
  });
  it("cílios e sobrancelha têm a lista delas; unhas e cílios, as duas", () => {
    expect(menu("Exemplo Lash").title).toBe("Comece pelos serviços de cílios e sobrancelhas");
    expect(menu("Cílios Exemplo").rows[0].name).toBe("Extensão de cílios fio a fio");
    const both = menu("Unhas e cílios").rows.map((r) => r.name);
    expect(both).toContain("Manicure");
    expect(both).toContain("Extensão de cílios fio a fio");
  });
  it("só sobrancelha tem a lista dela; unhas e sobrancelhas, as duas, sem cílios", () => {
    for (const n of ["Designer de Sobrancelhas Exemplo", "Exemplo Brows", "Micropigmentação Exemplo"]) expect(menu(n).title, n).toBe("Comece pelos serviços de sobrancelhas");
    const both = menu("Unhas e sobrancelhas").rows.map((r) => r.name);
    expect(both).toContain("Manicure");
    expect(both).toContain("Design com henna");
    expect(both.join()).not.toMatch(/cílios/);
  });
  it("beleza sem pista no nome também oferece unha em gel, sem tirar o que já vinha marcado", () => {
    const m = menu("Ana Exemplo");
    expect(m.rows.map((r) => r.name)).toContain("Unha em gel");
    expect(m.picked).toEqual(["corte-masculino", "corte-feminino", "barba"]);
  });
  it("escola começa pelas aulas, e toda linha vira um produto", () => {
    const s = { categorySlug: "servicos", serviceKind: "other", name: "Escola Exemplo" };
    const m = readyMenus(s).services!;
    expect(m.title).toBe("Comece pelas aulas e cursos");
    expect(m.rows.map((r) => r.name)).toContain("Aula particular");
    expect(serviceMenu("other", { text: "costureira exemplo" }).title).toBe("Comece pelos serviços que você faz");
    for (const store of [s, { categorySlug: "beleza", name: "Unhas e cílios" }, { categorySlug: "beleza", name: "Exemplo Lash" }])
      for (const r of readyMenus(store).services!.rows) expect(typeof readyProduct(store, "services", r.id, r.slots.map((x) => x.example ?? 10_000)), r.name).toBe("object");
  });
});

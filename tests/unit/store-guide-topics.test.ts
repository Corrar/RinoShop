import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { plain } from "@/lib/item-check/suggest";
import { doubtTopics } from "@/lib/store-guide/doubt";
import { MAX_REPLY } from "@/lib/store-guide/limits";
import { STORE_SECTIONS } from "@/lib/store-sections";
import { GUIDE_TOPICS, topicById, topicsFor } from "@/lib/store-guide/topics";

const ALL = { service: true, vehicles: true, food: true };
const CLOTHES = { service: false, vehicles: false, food: false, fashion: true };
const NUTRI = { service: true, vehicles: false, food: false, clients: true, month: { course: false, monthly: true } };
const SCHOOL = { service: true, vehicles: false, food: false, month: { course: true, monthly: false } };
const ids = GUIDE_TOPICS.map((t) => t.id);

/** todo o código do app: de onde saem os nomes dos botões */
function source(dir: string): string {
  return readdirSync(dir, { withFileTypes: true })
    .map((f) => (f.isDirectory() ? (f.name === "store-guide" ? "" : source(join(dir, f.name))) : /\.tsx?$/.test(f.name) ? readFileSync(join(dir, f.name), "utf8") : ""))
    .join("\n");
}

describe("os assuntos", () => {
  it("são de 35 a 75, cada um com nome próprio", () => {
    expect(ids.length).toBeGreaterThanOrEqual(35);
    expect(ids.length).toBeLessThanOrEqual(75);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(GUIDE_TOPICS.map((t) => t.question)).size).toBe(ids.length);
  });

  it.each(GUIDE_TOPICS.map((t) => [t.id, t] as const))("%s: texto curto e simples, para uma tela que existe", (_id, t) => {
    expect(t.id).toMatch(/^[a-z]+(-[a-z]+)*$/);
    expect(t.question.length).toBeLessThanOrEqual(80);
    expect(t.question).toMatch(/\?$/);
    expect(t.answer.length).toBeGreaterThan(60);
    expect(t.answer.length).toBeLessThanOrEqual(MAX_REPLY);
    expect(t.answer).toMatch(/[.!]$/);
    expect(t.label.length).toBeLessThanOrEqual(32);
    const all = `${t.question} ${t.answer} ${t.label}`;
    // sem travessão, valor, link, jargão nem promessa
    expect(all).not.toMatch(/[—–"]|R\$|https?:|www\.|\S@\S/);
    expect(plain(all)).not.toMatch(/\b(?:catalogo|portfolio|precificacao|upload|link externo|clique aqui|vai vender mais|vende mais|garant\w+)\b/);
    // a rota existe no disco, e a parte da loja também
    const [path, query] = t.href.split("#")[0].split("?");
    expect(existsSync(join("src/app", path, "page.tsx")), t.href).toBe(true);
    if (path === "/painel/pacientes" && query) expect(query).toBe("filtro=voltar");
    else if (query) expect(STORE_SECTIONS.map((x) => x.id as string)).toContain(new URLSearchParams(query).get("secao"));
  });

  it("os botões citados existem no app, com o mesmo nome", () => {
    const code = source("src");
    const missing = GUIDE_TOPICS.flatMap((t) => [...t.answer.matchAll(/“([^”]+)”/g)].map((m) => m[1]).filter((name) => !code.includes(name) && !code.includes(name.replace(/ pesar$/, " ${word}"))).map((name) => `${t.id}: ${name}`));
    expect(missing).toEqual([]);
  });

  // a loja de roupa troca alguns assuntos pelos dela: os dois nunca aparecem juntos
  it.each([["as lojas em geral", topicsFor({ ...ALL, service: false, vehicles: false }).concat(topicsFor(ALL))], ["a loja de roupa", topicsFor(CLOTHES)], ["a nutricionista", topicsFor(NUTRI)]] as const)("palavras sem acento, sem repetir no mesmo assunto nem entre dois: %s", (_who, topics) => {
    const seen = new Map<string, string>();
    const twice: string[] = [];
    for (const t of new Set(topics)) {
      expect(t.words.length, t.id).toBeGreaterThanOrEqual(3);
      for (const w of t.words) {
        expect(w, t.id).toBe(plain(w));
        if (seen.has(w)) twice.push(`${w}: ${seen.get(w)} e ${t.id}`);
        seen.set(w, t.id);
      }
    }
    expect(twice).toEqual([]);
  });

  it("acha pelo nome e deixa de fora o que não serve para a loja", () => {
    expect(topicById("cupom")?.href).toBe("/painel/cupons");
    expect(topicById("nada")).toBeUndefined();
    expect(topicById("constructor")).toBeUndefined();
    // quem já ligou o serviço e a garagem não precisa ouvir como liga, e serviço usa a agenda, não o pedido agendado
    expect(ids.filter((id) => !topicsFor(ALL).some((t) => t.id === id))).toEqual(["roupa-rapido", "roupa-dobrada", "vendi-na-loja", "acabou-tamanho", "peca-unica", "conjunto", "tamanho-e-cor", "so-novidades", "paciente-novo", "paciente-preencher", "paciente-relatorio", "paciente-volta", "paciente-proximas", "ligar-servico", "ligar-garagem", "pedido-agendado"]);
    expect(topicsFor({ service: false, vehicles: false, food: false }).filter((t) => t.needs === "fashion")).toEqual([]);
    const clothes = topicsFor(CLOTHES).map((t) => t.id);
    for (const id of ["tamanhos", "sabores", "estoque", "esgotado"]) expect(clothes).not.toContain(id);
    const shop = topicsFor({ service: false, vehicles: false, food: false }).map((t) => t.id);
    for (const id of ["agenda", "folga", "curso", "matricula", "veiculos", "meio-a-meio"]) expect(shop).not.toContain(id);
    for (const id of ["cadastrar-item", "foto-nao-vai", "ligar-servico", "entrega", "pix"]) expect(shop).toContain(id);
    expect(topicsFor({ service: false, vehicles: false, food: true }).map((t) => t.id)).toContain("meio-a-meio");
  });
});

/* ------------------------------ pergunta de verdade → assunto ------------------------------ */

const REAL: [string, string][] = [
  ["como cadastro um produto?", "cadastrar-item"],
  ["quero saber como coloca item novo na loja", "cadastrar-item"],
  ["onde eu mudo o preço de um produto?", "mudar-item"],
  ["como edito um produto que ja cadastrei", "mudar-item"],
  ["a foto não vai", "foto-nao-vai"],
  ["a foto nao carrega de jeito nenhum", "foto-nao-vai"],
  ["não consigo enviar a fotu", "foto-nao-vai"],
  ["a foto ficou deitada, como giro?", "foto-ajustar"],
  ["qual o tamanho da foto?", "foto-ajustar"],
  ["a foto fica cortada", "foto-ajustar"],
  ["como coloco a partir de no preço?", "a-partir-de"],
  ["como faço pra colocar sob orçamento", "sob-orcamento"],
  ["não quero mostrar o preço, tem como?", "sob-orcamento"],
  ["como vendo por kilo?", "por-medida"],
  ["como cobro por metro quadrado?", "por-medida"],
  ["dá pra cobrar por hora?", "por-medida"],
  ["como faço pra vender o cento de salgado", "por-quantidade"],
  ["quero vender por cento e meio cento como faz", "por-quantidade"],
  ["como coloco tamanho P M e G com preço diferente", "tamanhos"],
  ["onde coloco os tamanhos da roupa", "tamanhos"],
  ["como coloco os sabores?", "sabores"],
  ["cada sabor tem um preço, como faço?", "sabores"],
  ["como coloco meio a meio?", "meio-a-meio"],
  ["pizza de dois sabores como cadastra", "meio-a-meio"],
  ["como coloco adicional de bacon?", "adicionais"],
  ["como deixo a borda obrigatoria", "adicionais"],
  ["como monto um combo", "combo"],
  ["tem como vender feijoada so no sabado?", "dias-do-item"],
  ["quero que o item apareça só no almoço, como faz?", "dias-do-item"],
  ["acabou o produto, o que eu faço?", "esgotado"],
  ["como coloco como esgotado", "esgotado"],
  ["como controlo o estoque?", "estoque"],
  ["como coloco que é por encomenda com 3 dias de antecedência?", "encomenda"],
  ["como organizo as seções do cardápio", "secoes"],
  ["como mudo a ordem dos produtos?", "secoes"],
  ["tem como tirar foto do cardápio e cadastrar tudo?", "cardapio-inteiro"],
  ["posso mandar o pdf do cardapio?", "cardapio-inteiro"],
  ["da pra importar planilha?", "cardapio-inteiro"],
  ["já tenho cardápio digital, dá pra trazer?", "trazer-pelo-link"],
  ["como importo meu cardápio de outro site?", "trazer-pelo-link"],
  ["dá pra copiar os produtos do meu site?", "trazer-pelo-link"],
  ["tenho o link do meu cardápio, e agora?", "trazer-pelo-link"],
  ["como faço promoção?", "promocao"],
  ["como coloco desconto na terça", "promocao"],
  ["como faço leve 3 pague 2", "compre-e-leve"],
  ["como crio cupom de desconto?", "cupom"],
  ["o cupon de frete gratis como faz", "cupom"],
  ["como funciona o cartão fidelidade?", "fidelidade"],
  ["onde mostro meus trabalhos?", "trabalhos"],
  ["como mostro antes e depois?", "trabalhos"],
  ["como respondo um orçamento?", "pedidos-de-orcamento"],
  ["o cliente pode pedir orçamento por aqui?", "pedidos-de-orcamento"],
  ["como funciona a agenda?", "agenda"],
  ["como coloco outro profissional na agenda", "agenda"],
  ["vou tirar férias, como fecho a agenda?", "folga"],
  ["como coloco minha folga?", "folga"],
  ["como cadastro um curso com mensalidade?", "curso"],
  ["como cobro por mês?", "por-mes"],
  ["como vendo acompanhamento de 3 meses?", "por-mes"],
  ["como cobro aula por mês?", "curso"],
  ["onde vejo as matriculas", "matricula"],
  ["como coloco um carro pra vender?", "veiculos"],
  ["como mudo meu horario de funcionamento", "horario"],
  ["minha loja aparece fechada", "horario"],
  ["como fecho a loja hoje mais cedo?", "pausar"],
  ["como pauso os pedidos?", "pausar"],
  ["como coloco a taxa de entrega por bairro", "entrega"],
  ["onde coloco o frete?", "entrega"],
  ["só quero retirada no balcao, como faço?", "retirada"],
  ["como coloco minha chave pix?", "pix"],
  ["aceita cartao pelo app?", "pix"],
  ["como aceito um pedido?", "aceitar-pedido"],
  ["o cliente é avisado do pedido?", "avisar-cliente"],
  ["como apago um pedido de teste?", "apagar-pedido"],
  ["como cancelo um pedido?", "apagar-pedido"],
  ["a impressora não imprime", "impressora"],
  ["como conecto a impresora?", "impressora"],
  ["como coloco um funcionário para atender?", "equipe"],
  ["não recebo aviso de pedido no celular", "avisos"],
  ["o celular não toca quando chega pedido", "avisos"],
  ["como divulgo minha loja?", "divulgar"],
  ["onde baixo o cartaz com qr code", "divulgar"],
  ["qual é o link da minha loja?", "link"],
  ["o que é produto sob consulta?", "sob-consulta"],
  ["os clientes só veem pergunte no whatsapp, como tiro?", "sob-consulta"],
  ["por que minha loja não aparece?", "loja-nao-aparece"],
  ["minha loja sumiu da busca", "loja-nao-aparece"],
  ["como confiro se cadastrei certo?", "conferir"],
  ["apaguei um produto sem querer", "apagar-item"],
  ["como desfaço uma mudança?", "apagar-item"],
  ["como excluo um produto?", "apagar-item"],
  ["como troco a logo?", "pagina-da-loja"],
  ["onde mudo o telefone da loja?", "dados-da-loja"],
  ["posso fechar no domingo?", "horario"],
  ["da pra colocar opção de molho?", "adicionais"],
  ["como aumento o valor do bolo?", "mudar-item"],
  ["quero mudar a foto da capa da loja", "pagina-da-loja"],
  ["como mudo o nome da loja?", "dados-da-loja"],
  ["mudei de endereço, onde arrumo?", "dados-da-loja"],
  ["o endereço da loja está errado", "dados-da-loja"],
  ["quanto custa usar o Vitraa?", "quanto-custa"],
  ["vocês cobram comissão por pedido?", "quanto-custa"],
  ["como mudo de plano?", "quanto-custa"],
  ["é de graça?", "quanto-custa"],
  ["como vejo minhas vendas?", "ver-vendas"],
  ["quanto eu vendi esse mês?", "ver-vendas"],
  ["onde fica o relatório?", "ver-vendas"],
  ["o que eu mais vendo?", "ver-vendas"],
  ["como troco minha senha?", "senha-e-email"],
  ["esqueci a senha", "senha-e-email"],
  ["quero trocar o e-mail de acesso", "senha-e-email"],
];

describe("a pergunta acha o assunto certo", () => {
  it("são mais de 60 perguntas, e cada assunto principal tem a sua", () => {
    expect(REAL.length).toBeGreaterThanOrEqual(60);
    expect(REAL.filter(([, id]) => !topicById(id)).map(([, id]) => id)).toEqual([]);
  });

  it.each(REAL)("%s → %s", (question, id) => {
    expect(doubtTopics(question, ALL)[0]).toBe(id);
  });

  it.each([
    ["como cadastro um paciente?", "paciente-novo"],
    ["onde fica a ficha do paciente?", "paciente-novo"],
    ["como peço para o paciente preencher os dados?", "paciente-preencher"],
    ["tem um formulário para ele preencher?", "paciente-preencher"],
    ["como mando o relatório para o paciente?", "paciente-relatorio"],
    ["como vejo o relatório?", "paciente-relatorio"],
    ["onde vejo o relatório de vendas?", "ver-vendas"],
    ["como faço o plano alimentar?", "paciente-novo"],
    ["onde ficam meus pacientes?", "paciente-novo"],
    ["como faço a avaliação do paciente?", "paciente-novo"],
    ["como vejo quem precisa voltar?", "paciente-volta"],
    ["como funciona a fila de retorno?", "paciente-volta"],
    ["como marco as próximas consultas?", "paciente-proximas"],
    ["como marco as próximas do acompanhamento?", "paciente-proximas"],
    ["como funciona a agenda?", "agenda"],
    ["o paciente marca sozinho?", "agenda"],
    ["como cobro por mês?", "por-mes"],
    ["como vendo acompanhamento de 3 meses?", "por-mes"],
    ["como cobro mensalidade?", "por-mes"],
    ["onde vejo minhas vendas?", "ver-vendas"],
  ])("na área de pacientes: %s → %s", (question, id) => {
    expect(doubtTopics(question, NUTRI)[0]).toBe(id);
    expect(topicsFor(NUTRI).map((t) => t.id)).toContain(id);
  });

  it("quem não tem pacientes não ouve falar deles", () => {
    for (const place of [ALL, CLOTHES, SCHOOL]) expect(topicsFor(place).filter((t) => t.id.startsWith("paciente"))).toEqual([]);
    expect(doubtTopics("como mando o relatório para o paciente?", ALL).filter((id) => id.startsWith("paciente"))).toEqual([]);
  });

  it("por mês: só o jeito que o cadastro desta loja mostra", () => {
    const has = (place: Parameters<typeof topicsFor>[0]) => topicsFor(place).map((t) => t.id).filter((id) => ["por-mes", "curso", "matricula"].includes(id));
    expect(has(NUTRI)).toEqual(["por-mes"]);
    expect(has(SCHOOL)).toEqual(["curso", "matricula"]);
    expect(has(ALL)).toEqual(["por-mes", "curso", "matricula"]);
    expect(has({ ...ALL, month: { course: true, monthly: true } })).toEqual(["por-mes", "curso", "matricula"]);
    // a escola só tem “Por mês (curso)”: a resposta não manda escolher “Por mês”
    for (const q of ["como cobro por mês?", "como vendo acompanhamento de 3 meses?", "como cobro mensalidade?"]) {
      expect(doubtTopics(q, SCHOOL)[0], q).toBe("curso");
      expect(doubtTopics(q, NUTRI)[0], q).toBe("por-mes");
    }
    expect(topicById("por-mes")!.answer).toContain("“Por mês”");
    expect(topicById("curso")!.answer).toContain("“Por mês (curso)”");
  });

  it("numa loja que não é de serviço, a agenda leva a ligar o atendimento", () => {
    const shop = { service: false, vehicles: false, food: false };
    expect(doubtTopics("como uso a agenda?", shop)[0]).toBe("ligar-servico");
    expect(doubtTopics("quero vender carro, onde coloco?", shop)[0]).toBe("ligar-garagem");
  });

  it("loja de produto recebe pedido agendado", () => {
    const shop = { service: false, vehicles: false, food: true };
    for (const q of ["dá pra receber pedido com a loja fechada?", "como o cliente agenda um pedido?", "o cliente pode pedir para amanhã?"]) expect(doubtTopics(q, shop)[0], q).toBe("pedido-agendado");
  });

  it.each(["qual a capital da frança?", "quem ganhou o jogo ontem?", "blá blá blá"])("%s → nenhum", (question) => {
    expect(doubtTopics(question, ALL)).toEqual([]);
  });
});

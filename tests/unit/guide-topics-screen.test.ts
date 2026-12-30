/** Assistente: as dúvidas comuns de cada loja, a lista inteira por assunto e a busca dela. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, back: () => {} }) }));

import { AnswerView } from "@/components/painel/guide/answer";
import { areaOf, commonTopics, groupTopics, onScreen, searchTopics, topicsOf } from "@/components/painel/guide/guide-topics";
import { AllTopics, CommonTopics, TopicRows } from "@/components/painel/guide/topics";
import { SERVICE_KINDS, cleanServiceKind } from "@/lib/service-kinds";
import { GUIDE_TOPICS, topicById } from "@/lib/store-guide/topics";

const text = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|").replaceAll("&amp;", "&").replaceAll("&quot;", '"');
const none = () => {};
const kinds = SERVICE_KINDS.map((k) => cleanServiceKind(k.id)!);
const place = (o: object = {}) => ({ photoReading: true, vehicles: false, service: false, ...o });

describe("dúvidas comuns", () => {
  it("de 4 a 6 em toda loja, sem repetir, e só as que servem para ela", () => {
    for (const t of ["sweets", "food", "fashion", "retail", ...kinds] as const)
      for (const vehicles of [false, true]) {
        const at = place({ vehicles, service: kinds.includes(t as never) });
        const list = commonTopics(t, at).map((x) => x.id);
        expect(list.length, t).toBeGreaterThanOrEqual(4);
        expect(list.length, t).toBeLessThanOrEqual(6);
        expect(new Set(list).size).toBe(list.length);
        const fits = topicsOf(t, at).map((x) => x.id);
        for (const id of list) expect(fits, `${t}: ${id}`).toContain(id);
      }
    expect(commonTopics("food", place())[0].id).toBe("meio-a-meio");
    expect(commonTopics("auto", place({ service: true, vehicles: true }))[0].id).toBe("veiculos");
    expect(commonTopics("health", place({ service: true })).map((t) => t.question).join(" ")).not.toMatch(/antes e depois/);
  });
  it("a lista inteira fica em grupos com nome, sem perder nem repetir assunto", () => {
    const groups = groupTopics(GUIDE_TOPICS);
    expect(groups.flatMap((g) => g.topics.map((t) => t.id)).sort()).toEqual(GUIDE_TOPICS.map((t) => t.id).sort());
    // assunto novo sem grupo cai em "Mais assuntos": dê um lugar a ele em guide-topics.ts
    expect(groups.map((g) => g.title)).not.toContain("Mais assuntos");
    expect(groupTopics([topicById("pix")!])).toHaveLength(1);
  });
  it("a busca aceita sem acento e palavras do meio da frase", () => {
    const ids = (q: string) => searchTopics(GUIDE_TOPICS, q).map((t) => t.id);
    expect(ids("Férias")).toContain("folga");
    expect(ids("como coloco a foto")).toContain("foto-nao-vai");
    expect(ids("impressora")[0]).toBe("impressora");
    expect(ids("zzz")).toEqual([]);
    // só palavras soltas não filtram nada
    expect(ids("como")).toHaveLength(GUIDE_TOPICS.length);
  });
  it("as linhas são botões fechados, e Ver todas vem no fim", () => {
    const html = renderToStaticMarkup(createElement(CommonTopics, { topics: commonTopics("food", place()), onAll: none }));
    expect(html).toMatch(/aria-expanded="false"[\s\S]*Como faço pizza meio a meio\?/);
    expect(text(html)).toMatch(/Ver todas\|$/);
    expect(html).not.toContain(topicById("meio-a-meio")!.answer.slice(0, 20));
    expect(renderToStaticMarkup(createElement(CommonTopics, { topics: [], onAll: none }))).toBe("");
    const all = text(renderToStaticMarkup(createElement(AllTopics, { topics: topicsOf("food", place()), onBack: none, onAsk: none })));
    for (const x of ["Dúvidas comuns", "Voltar", "Minha loja", "Como recebo por Pix"]) expect(all).toContain(x);
    expect(renderToStaticMarkup(createElement(TopicRows, { topics: [topicById("pix")!] }))).toContain("min-h-[56px]");
  });
});

describe("o nome da área de itens é o do menu da loja", () => {
  const all = (trade: Parameters<typeof topicsOf>[0], o: object = {}) => topicsOf(trade, place(o)).map((t) => `${t.answer} ${t.label}`).join(" ").replaceAll("“Produtos sob consulta”", "");
  it("cada ramo lê o seu, e o nome da opção continua inteiro", () => {
    expect(["food", "sweets", "fashion", "retail", "health", "beauty"].map((t) => areaOf(t as never))).toEqual(["Cardápio", "Cardápio", "Peças", "Produtos", "Serviços", "Serviços"]);
    for (const [trade, area] of [["food", "Cardápio"], ["fashion", "Peças"], ["health", "Serviços"]] as const) {
      expect(all(trade), trade).toContain(`Abrir ${area}`);
      expect(all(trade), trade).not.toContain("Produtos");
    }
    expect(all("health", { service: true })).toContain("Vá em Serviços e toque em “Novo serviço”");
    expect(onScreen("Ligue “Produtos sob consulta” em Minha loja. Depois abra Produtos.", "Serviços")).toBe("Ligue “Produtos sob consulta” em Minha loja. Depois abra Serviços.");
    // loja de produtos: os mesmos textos, só sem falar em cardápio
    const said = (t: { answer: string; question: string }) => `${t.question} ${t.answer}`;
    for (const t of topicsOf("retail", place())) if (!/cardápio/.test(said(topicById(t.id)!))) expect(t).toEqual(topicById(t.id));
  });
});

describe("a resposta", () => {
  const show = (reply: object = {}, more: object = {}) =>
    renderToStaticMarkup(createElement(AnswerView, { answered: { question: "a foto não vai de jeito nenhum", from: "tell", reply: { answer: "A foto pode estar grande. Tente outra.", topics: ["foto-nao-vai", "foto-ajustar"], support: false, source: "ai", ...reply }, ...(more as { answered?: object }).answered }, more: "", changes: false, plan: false, support: "https://exemplo.test/ajuda", waiting: false, problem: null, onMore: none, onSend: none, onBack: none, onPlan: none, onCancel: none, onRetry: none, ...Object.fromEntries(Object.entries(more).filter(([k]) => k !== "answered")) }));
  it("a pergunta em cima, a resposta, o botão da tela certa e os outros assuntos em linhas", () => {
    const html = show();
    const main = topicById("foto-nao-vai")!;
    expect(html).toMatch(/<h1[^>]*tabindex="-1"[^>]*>a foto não vai de jeito nenhum/i);
    expect(html).toMatch(new RegExp(`href="${main.href}"[^>]*>${main.label}`));
    const t = text(html);
    for (const x of ["Você perguntou", "A foto pode estar grande. Tente outra.", topicById("foto-ajustar")!.question, "Quer perguntar outra coisa?"]) expect(t, x).toContain(x);
    // o assunto do botão não se repete na lista
    expect(t).not.toContain(main.question);
    expect(t).not.toContain("Falar com o suporte");
    expect(html).not.toContain("—");
  });
  it("a revisão já achou o combo montado uma vez só: o botão abre o item dele", () => {
    const combo = { answer: topicById("monta-cada-um")!.answer, topics: ["monta-cada-um"] };
    const door = { label: "Abrir o item", href: "/painel/produtos/p1#opcoes" };
    expect(show(combo, { doors: { "monta-cada-um": door } })).toMatch(/href="\/painel\/produtos\/p1#opcoes"[^>]*>Abrir o item/);
    expect(show(combo)).toMatch(/href="\/painel\/produtos"[^>]*>Abrir Produtos/);
    // um passo por linha
    expect(combo.answer.split("\n").map((l) => l.slice(0, 2))).toEqual(["1.", "2.", "3."]);
  });
  it("a resposta e o botão também dizem o nome do menu", () => {
    const t = text(show({ answer: topicById("cadastrar-item")!.answer, topics: ["apagar-item", "cadastrar-item"] }, { area: "Serviços" }));
    expect(t).toContain("Vá em Serviços");
    expect(t).toContain("Abrir Serviços");
    expect(t).not.toContain("Produtos");
  });
  it("problema: o suporte aparece junto, em outra aba", () => {
    expect(show({ support: true })).toMatch(/href="https:\/\/exemplo\.test\/ajuda" target="_blank" rel="noopener noreferrer"[^>]*>[\s\S]*Falar com o suporte/);
  });
  it("sem certeza: pergunta qual é o caso, com os assuntos para tocar", () => {
    const html = show({ answer: "" });
    expect(html).toMatch(/<h1[^>]*>Qual destes é o seu caso\?/);
    for (const x of ["a foto não vai de jeito nenhum", topicById("foto-nao-vai")!.question, topicById("foto-ajustar")!.question, "Não é nenhum destes?"]) expect(text(html)).toContain(x);
  });
  it("nada serviu, ou o assunto não existe mais: diz isso e oferece o suporte", () => {
    for (const topics of [[], ["assunto-que-saiu"]]) {
      const t = text(show({ answer: "", topics }));
      expect(t).toContain("Essa eu ainda não sei responder");
      expect(t).toContain("Falar com o suporte");
    }
  });
  it("veio do meio de uma sugestão: o Voltar leva a ela; do começo, há um botão para ela", () => {
    expect(text(show({}, { plan: true, answered: { from: "plan" }, changes: true }))).toMatch(/^\|\s*Voltar para a sugestão\|/);
    expect(show({}, { plan: true, answered: { from: "plan" }, changes: true })).toContain("Pergunte ou peça uma mudança");
    expect(text(show({}, { plan: true })).match(/Voltar para a sugestão/g)).toHaveLength(1);
    expect(text(show())).not.toContain("Voltar para a sugestão");
  });
  it("esperando a próxima: a espera fica no lugar do campo, com cancelar", () => {
    const html = show({}, { waiting: true, more: "e a entrega?" });
    expect(html).toMatch(/role="status"/);
    expect(html).not.toContain('id="guia-mais"');
    for (const x of ["e a entrega?", "Cancelar"]) expect(text(html)).toContain(x);
  });
});

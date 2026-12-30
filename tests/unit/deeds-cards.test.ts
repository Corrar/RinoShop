/** Os cartões das ordens: antes e depois, Desfazer, pergunta de um toque e "Já deixei pronto". */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), unstable_rethrow: () => {}, unstable_isUnrecognizedActionError: () => false }));
vi.mock("@/app/painel/assistente/deed-actions", () => ({ doDeeds: vi.fn(), undoDeeds: vi.fn(), doReady: vi.fn() }));

import { doDeeds } from "@/app/painel/assistente/deed-actions";
import { DeedCard, afterAsk, afterUndo, doPick, entriesOf, titleOf } from "@/components/painel/guide/deed-card";
import { START, dropItem, type GuideState } from "@/components/painel/guide/guide-state";
import { ReadyCard } from "@/components/painel/guide/ready-card";
import type { DeedReply } from "@/lib/store-guide/deeds/types";

const text = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|").replaceAll("\u00a0", " ");
const none: DeedReply = { done: null, asks: [], problems: [] };
const done: DeedReply["done"] = {
  lines: [{ title: "Consulta", what: "Preço", before: "R$ 180,00", after: "R$ 200,00" }, { title: "Retorno", what: "Na loja", before: "À mostra", after: "Escondido", note: "Eu não apago nada." }],
  undo: [{ kind: "price", id: "c", from: 20_000, to: 18_000 }],
};
const ask = { question: "Só desta vez ou toda semana?", options: [{ label: "Só esta sexta", deeds: [{ kind: "close" as const, day: "2027-01-01", endDay: "2027-01-01", start: 0, end: 1440 }] }, { label: "Ver a agenda", href: "/painel/agenda" }, { label: "Deixar como está", deeds: [] }] };
const card = (reply: DeedReply, more: object = {}) => renderToStaticMarkup(createElement(DeedCard, { reply, ...more }));

describe("cartão da ordem", () => {
  it("mostra o antes e o depois, a observação e um Desfazer só", () => {
    const html = card({ ...none, done });
    const t = text(html);
    for (const x of ["Pronto", "Consulta", "Preço", "R$ 180,00", "R$ 200,00", "Eu não apago nada."]) expect(t).toContain(x);
    expect(html.match(/Desfazer/g)).toHaveLength(1);
    // quem ouve a tela entende qual é qual
    expect(html).toMatch(/sr-only[^>]*>de /);
  });
  it("pergunta: cada opção é um toque; a que abre tela é link", () => {
    const html = card({ ...none, asks: [ask] });
    expect(text(html)).toContain("Preciso confirmar");
    expect(html).toMatch(/<a [^>]*href="\/painel\/agenda"/);
    expect(html.match(/<button/g)).toHaveLength(2);
    expect(html).not.toContain("Desfazer");
  });
  it("problema, já está assim e pedaço que faltou entender", () => {
    const t = text(card({ ...none, problems: ["Isso mudou depois. Deixei como está."] }, { already: ["Consulta já custa R$ 200,00."], missed: true }));
    expect(t).toContain("Nada mudou");
    expect(t).toContain("Isso mudou depois.");
    expect(t).toContain("Consulta já custa R$ 200,00.");
    expect(t).toContain("Não entendi uma parte. Escreva só ela de novo.");
  });
  it("o valor que ficou sem lugar aparece no aviso", () =>
    expect(text(card(none, { missed: true, left: ["R$\u00a045,00"] }))).toContain("Não achei o lugar de R$ 45,00. Escreva só essa parte de novo."));
  it("nada para mostrar: não aparece", () => expect(card(none)).toBe(""));
  it("todo botão tem pelo menos 44 px e nenhum texto tem travessão", () => {
    const html = card({ done, asks: [ask], problems: ["Não deu."] });
    for (const [tag] of html.matchAll(/<(?:button|a) [^>]*>/g)) expect(tag).toMatch(/min-h-11|h-12|min-h-12/);
    expect(html).not.toMatch(/—|–/);
  });
});

describe("depois do toque", () => {
  it("feito a partir da pergunta também conta: o próximo passo aparece", async () => {
    const told = vi.fn();
    vi.mocked(doDeeds).mockResolvedValueOnce({ ...none, done });
    expect(await doPick(ask.options[0].deeds!, told)).toMatchObject({ done });
    expect(told).toHaveBeenCalledTimes(1);
    vi.mocked(doDeeds).mockResolvedValueOnce({ ...none, problems: ["Não deu."] });
    await doPick(ask.options[0].deeds!, told);
    expect(told).toHaveBeenCalledTimes(1);
  });
  it("só desta lista: o item sai da sugestão, e o cartão diz que a loja não mudou", () => {
    const plan = { items: [{ id: "a", name: "Consulta" }, { id: "b", name: "Drenagem" }] } as unknown as GuideState["plan"];
    expect(dropItem({ ...START, plan }, "Consulta").plan?.items.map((i) => i.name)).toEqual(["Drenagem"]);
    expect(dropItem(START, "Consulta")).toEqual({});
    expect(afterAsk(entriesOf({ ...none, asks: [ask] }), 0, null, "Tirei desta lista. Na loja nada mudou.")[0]).toMatchObject({ kind: "said", text: "Tirei desta lista. Na loja nada mudou." });
  });
  it("a resposta entra no lugar da pergunta", () => {
    const list = entriesOf({ done, asks: [ask], problems: [] });
    const at = list.find((e) => e.kind === "ask")!.id;
    expect(afterAsk(list, at, { ...none, done }).map((e) => e.kind)).toEqual(["done", "done"]);
    expect(afterAsk(list, at, null).at(-1)).toMatchObject({ kind: "said", text: "Deixei como está." });
    expect(new Set(afterAsk(list, at, { done, asks: [ask], problems: ["x"] }).map((e) => e.id)).size).toBe(4);
  });
  it("desfeito não volta a oferecer Desfazer; sem conseguir, diz por quê", () => {
    const list = entriesOf({ ...none, done });
    expect(afterUndo(list, list[0].id, { ...none, done })[0]).toMatchObject({ kind: "done", undone: true, closed: true });
    expect(afterUndo(list, list[0].id, { ...none, problems: ["Isso mudou depois. Deixei como está."] })).toMatchObject([{ kind: "said", text: "Isso mudou depois. Deixei como está." }]);
    expect(titleOf(afterUndo(list, list[0].id, { ...none, done }))).toBe("Desfeito");
  });
});

describe("já deixei pronto", () => {
  const ready = (rows: { title: string; text: string }[]) => renderToStaticMarkup(createElement(ReadyCard, { storeId: "s", rows, deeds: [{ kind: "time", id: "c", from: null, to: 60 }] }));
  it("lista curta, com um botão só para fazer tudo", () => {
    const html = ready([{ title: "Consulta", text: "dura 1h · volta em 30 dias" }]);
    for (const x of ["Já deixei pronto", "Consulta", "dura 1h · volta em 30 dias", "Fazer tudo", "Agora não"]) expect(text(html)).toContain(x);
    expect(html.match(/Fazer tudo/g)).toHaveLength(1);
  });
  it("muitos itens: mostra 3 e abre o resto", () => {
    const html = ready(Array.from({ length: 7 }, (_, i) => ({ title: `Serviço ${i}`, text: "dura 1h" })));
    expect(text(html)).toContain("Ver mais 4");
    expect(text(html)).not.toContain("Serviço 3");
  });
  it("lista vazia não aparece", () => expect(ready([])).toBe(""));
});

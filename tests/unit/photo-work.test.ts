import { describe, expect, it } from "vitest";
import { looseText, sureText } from "@/components/painel/photo/texts";
import { EMPTY_DRAFT, answer, answerFirst, askNow, askShop, confirm, couldBeAddon, editGroup, editRow, emptyWork, groupLabel, groupState, groupsOf, landedIn, pendingAsks, pickPrice, placeGroup, priceChange, pricedByHand, removeRow, renameSection, rowNotes, rowPrice, rowProblem, takeReading, toAddons, toDraft, toGroup, withList, type Work } from "@/components/painel/photo/work";
import { groupRows } from "@/components/painel/photo-groups";
import type { MenuReading } from "@/lib/product-photo/client";
import { photoDoubts } from "@/lib/product-photo/doubts";
import type { PhotoGroup } from "@/lib/product-photo/groups";
import { nameIndex } from "@/lib/product-photo/names";
import { choiceToRow } from "@/lib/product-photo/moves";
import type { PhotoRow } from "@/lib/product-photo/rows";

const row = (key: string, name: string, section: string, over: Partial<PhotoRow> = {}): PhotoRow => ({ key, name, price: "20,00", priceType: "FIXED", description: "", section, unsure: false, ...over });
const group = (key: string, name: string, over: Partial<PhotoGroup> = {}): PhotoGroup => ({ key, name, min: 0, max: 20, unsure: false, choices: [{ name: "Bacon", price: "3,00" }, { name: "Ovo", price: "2,00" }], ...over });
const work = (over: Partial<Work> = {}): Work => ({
  ...emptyWork(),
  items: [row("r0", "Lanche da casa", "Lanches", { groups: ["g0"] }), row("r1", "Lanche simples", "Lanches", { groups: ["g0"] }), row("r2", "Adicional de queijo", "Adicionais", { price: "4,00" }), row("r3", "Suco de uva", "Bebidas")],
  groups: [group("g0", "Adicionais do lanche")],
  ...over,
});
const reading = (over: Partial<MenuReading>): MenuReading => ({ items: [], groups: [], questions: [], look: [], checked: true, guarded: false, unread: 0, cut: false, session: null, ...over });

describe("rascunho", () => {
  it("lista vazia guarda o mesmo de sempre, e a lista antiga (sem grupos) serve de rascunho", () => {
    expect(JSON.stringify(toDraft(emptyWork()))).toBe('{"rows":[]}');
    expect(EMPTY_DRAFT).toEqual({ rows: [] });
  });
  it("ida e volta não perde grupos nem respostas, inclusive de foto só com adicionais", () => {
    for (const w of [work({ done: ["x"], shop: { g0: ["p1"] } }), work({ items: [] })]) {
      const { rows, more } = JSON.parse(JSON.stringify(toDraft(w)));
      expect({ ...emptyWork(), ...more, items: rows }).toEqual(w);
    }
  });
});

describe("mudanças", () => {
  it("anota o que a pessoa corrigiu e o que tirou; ligar um grupo não conta como corrigir a linha", () => {
    const w = editRow(removeRow(work(), "r3"), "r0", { price: "22,00" });
    expect([w.kept, w.gone]).toEqual([["r0"], ["Suco de uva"]]);
    const p = placeGroup(work(), "g0", ["r1", "r3"], ["p9"]);
    expect(p.items.map((r) => r.groups)).toEqual([undefined, ["g0"], undefined, ["g0"]]);
    expect([p.kept, p.shop]).toEqual([["g0"], { g0: ["p9"] }]);
  });
  it("campo apagado sai da linha", () => {
    const w = editRow(work({ items: [row("r0", "Bolo", "Doces", { promo: "15,00", groups: ["g0"] })] }), "r0", { promo: undefined, groups: [] });
    expect(Object.keys(w.items[0])).not.toEqual(expect.arrayContaining(["promo"]));
    expect("groups" in w.items[0]).toBe(false);
  });
  it("mudar o nome da seção muda em todos os itens dela", () => {
    expect(renameSection(work(), "lanches", " Sanduíches ").items.map((r) => r.section)).toEqual(["Sanduíches", "Sanduíches", "Adicionais", "Bebidas"]);
    expect(renameSection(work(), "Lanches", "  ")).toEqual(work());
  });
  it("escolha que vira item volta como item novo, com a chave guardada", () => {
    const w = withList(work(), choiceToRow(work(), "g0", 0));
    expect(w.items.at(-1)).toMatchObject({ name: "Bacon", price: "3,00", section: "Adicionais do lanche" });
    expect(w.kept).toEqual(expect.arrayContaining(["g0", w.items.at(-1)!.key]));
  });
});

describe("É um adicional", () => {
  it("entra no grupo escolhido mesmo que a leitura tenha ligado um grupo nele", () => {
    const w = work();
    w.items[2].groups = ["g0"];
    const { work: next, left } = toGroup(w, ["r2"], { group: "g0" });
    expect(left).toEqual([]);
    expect(next.items.map((r) => r.key)).toEqual(["r0", "r1", "r3"]);
    expect(next.groups[0].choices.at(-1)).toEqual({ name: "Queijo", price: "4,00" });
    expect(next.gone).toEqual(["Adicional de queijo"]);
  });
  it("avisa o que não coube porque o grupo já tem o nome com outro preço", () => {
    const w = work();
    w.items[2] = row("r2", "Adicional de bacon", "Adicionais", { price: "9,00" });
    expect(toGroup(w, ["r2"], { group: "g0" }).left).toEqual(["Adicional de bacon"]);
    expect(toGroup(w, ["r2"], { group: "g0" }).work.items).toHaveLength(4);
  });
});

describe("perguntas", () => {
  const asked = () => {
    const w = work();
    return { ...w, questions: photoDoubts(w).questions };
  };
  it("respondida não volta, nem quando a próxima leitura pergunta de novo", () => {
    const w = asked();
    const [q] = askNow(w);
    expect(q.text).toContain("Adicional de queijo");
    const alone = answer(w, q, q.answers[1].effect);
    expect(askNow(alone)).toEqual([]);
    expect(rowNotes(alone, "food").has("r2")).toBe(false);
    expect(alone.kept).toContain("r2");
    expect(askNow(takeReading(alone, reading({ items: alone.items, groups: alone.groups, questions: [q] }), "food"))).toEqual([]);
  });
  it("a pergunta que ficou aberta continua depois de outra leitura", () => {
    const w = asked();
    expect(askNow(takeReading(w, reading({ items: w.items, groups: w.groups }), "food"))).toHaveLength(1);
  });
  it("preço digitado na linha fecha a pergunta do preço", () => {
    const base = work({ items: [row("r0", "Lanche da casa", "Lanches", { price: "" })], groups: [] });
    const w = { ...base, questions: photoDoubts(base).questions };
    expect(askNow(w)).toHaveLength(1);
    expect(askNow(pricedByHand(editRow(w, "r0", { price: "18,00" }), { row: "r0" }))).toEqual([]);
  });
  it("escolher os itens no cartão fecha a pergunta de onde o grupo vale", () => {
    const base = work({ groups: [group("g0", "Adicionais do lanche", { unsure: true })], items: work().items.filter((r) => r.key !== "r2").map((r) => (r.key === "r1" ? row("r1", r.name, r.section) : r)) });
    const w = { ...base, questions: photoDoubts(base).questions };
    expect(askNow(w)[0]).toMatchObject({ kind: "where", answers: [{ label: "Só Lanche da casa" }, { label: "Todos, menos bebidas" }] });
    for (const next of [placeGroup(w, "g0", ["r0"], []), confirm(w, "g0"), answer(w, askNow(w)[0], askNow(w)[0].answers[0].effect)]) {
      expect(askNow(next)).toEqual([]);
      expect(groupState(next, next.groups[0]).note).toBeNull();
    }
  });
  it("marca da conferência fica até a pessoa dizer que está certo", () => {
    const w = takeReading(work({ items: [row("r0", "Pão", "Lanches")] }), reading({ items: [row("r0", "Pão", "Lanches")], look: [{ key: "r0", why: "Pode ser um adicional" }] }), "food");
    expect(rowNotes(w, "food").get("r0")).toBe("Pode ser um adicional");
    expect(rowNotes(confirm(w, "r0"), "food").size).toBe(0);
  });
});

describe("grupos", () => {
  it("diz o que falta e separa dois de mesmo nome", () => {
    const w = work({ groups: [group("g0", "Extras"), group("g1", "Extras", { choices: [{ name: "Bacon", price: "" }] }), group("g2", "Molhos")] });
    w.items[3].groups = ["g1"];
    expect(w.groups.map((g) => groupLabel(w, g))).toEqual(["Extras (2 itens)", "Extras (Suco de uva)", "Molhos"]);
    expect(groupState(w, w.groups[1]).issue).toContain("Falta o preço");
    expect(groupState(w, w.groups[2])).toMatchObject({ issue: null, items: 0, note: "Falta dizer em quais itens vale" });
    expect(groupState({ ...w, shop: { g2: ["p1"] } }, w.groups[2]).note).toBeNull();
  });
  it("“Criar outro” vale para os grupos de mesmo nome, e só para eles", () => {
    const w = work({ groups: [group("g0", "Extras"), group("g1", "extras "), group("g2", "Molhos")] });
    const asks = [{ key: "g1", name: "Extras" }, { key: "g2", name: "Molhos" }];
    expect(pendingAsks(w, { g0: { into: "new" } }, asks)).toEqual({ answers: { g0: { into: "new" }, g1: { into: "new" } }, rest: [asks[1]] });
    expect(pendingAsks(w, { g0: { into: "abc", rev: 1 } }, asks).rest).toEqual(asks);
    // já respondida e perguntada de novo: volta para a pessoa, sem girar sozinha
    expect(pendingAsks(w, { g0: { into: "new" }, g1: { into: "new" } }, asks).rest).toEqual(asks);
  });
  it("manda junto os itens que a loja já tem e as respostas", () => {
    expect(toAddons(work({ shop: { g0: ["p1"] } }), { g0: { into: "abc", rev: 3 } }, { remove: ["p2"] })).toEqual({
      groups: [{ key: "g0", name: "Adicionais do lanche", min: 0, max: 20, choices: group("g0", "").choices, into: "abc", rev: 3, items: ["p1"] }],
      remove: ["p2"],
    });
    expect(editGroup(work(), "g0", { name: "Extras" }).kept).toEqual(["g0"]);
  });
});

it("seções iguais com outra escrita ficam juntas", () => {
  expect(groupRows([row("a", "A", "Bebidas"), row("b", "B", "bebidas "), row("c", "C", "")]).map(([n, l]) => [n, l.length])).toEqual([["Bebidas", 2], ["Cardápio", 1]]);
});

it("preço como o cliente vai ver", () => {
  const t = (over: Partial<PhotoRow>) => rowPrice(row("a", "A", "S", over)).text.replace(/\u00a0/g, " ");
  expect([t({}), t({ priceType: "FROM" }), t({ priceType: "QUOTE" }), t({ price: "" }), t({ promo: "15,00" }), t({ measure: { unit: "kg" } })]).toEqual(["R$ 20,00", "a partir de R$ 20,00", "Sob consulta", "Sem preço", "R$ 15,00", "R$ 20,00 /kg"]);
});

describe("importar de novo", () => {
  const shop = (over = {}) => ({ name: "Caipira", section: "Lanches", price: 3800, promoPrice: null, priceType: "FIXED", shown: "R$ 38,00", ...over });
  const spot = (r: PhotoRow, over = {}) => nameIndex([shop(over)]).place(r);
  const change = (r: PhotoRow, over = {}) => priceChange(r, spot(r, over));
  const nb = (s: string | null | undefined) => s?.replace(/\u00a0/g, " ");
  it("mostra o preço de hoje quando ele muda, e diz quando continua igual", () => {
    const up = change(row("r0", "Caipira", "Lanches", { price: "40,00" }));
    expect(nb(up.was)).toBe("R$ 38,00");
    expect(up.what).toBe("Já existe: atualiza preço e descrição");
    expect(change(row("r0", "Caipira", "Lanches", { price: "38,00" }))).toEqual({ what: "Já existe: o preço continua igual", was: undefined });
  });
  it("promoção nova muda; a que a foto não mostra continua", () => {
    expect(nb(change(row("r0", "Caipira", "Lanches", { price: "38,00", promo: "35,00" })).was)).toBe("R$ 38,00");
    expect(change(row("r0", "Caipira", "Lanches", { price: "38,00" }), { promoPrice: 3500, shown: "R$ 35,00" }).was).toBeUndefined();
  });
  it("item novo, com preço próprio ou sem preço na foto não mostra troca", () => {
    expect(change(row("r0", "Outro", "Lanches"))).toEqual({ what: null, was: undefined });
    expect(change(row("r0", "Caipira", "Lanches", { price: "40,00" }), { keeps: true }).was).toBeUndefined();
    expect(change(row("r0", "Caipira", "Lanches", { price: "", priceType: "QUOTE" }))).toEqual({ what: "Já existe: atualiza só a descrição. O preço continua o de hoje", was: undefined });
  });
});

describe("adicional que a loja já tem", () => {
  const shop = { groups: [{ name: "Molhos", choices: [{ name: "Molho da casa", price: 400 }, { name: "Maionese", price: 400 }] }], products: ["Lanche da casa"] };
  const list = () => work({ items: [row("r0", "Lanche da casa", "Lanches"), row("r1", "Molho da casa", "Molhos", { price: "4,00" }), row("r2", "Maionese", "Molhos", { price: "4,00" })], groups: [] });
  it("pergunta uma vez só, no lugar da pergunta geral, e tira da lista", () => {
    const w = { ...list(), questions: photoDoubts(list(), { hints: [{ kind: "addon", rows: ["r1", "r2"] }] }).questions };
    const next = askShop(w, shop);
    expect(askNow(next).filter((q) => q.kind === "addon").map((q) => q.text)).toEqual(["Estes 2 itens já são adicionais em “Molhos”. Deixar assim?"]);
    const q = askNow(next)[0];
    expect(answer(next, q, q.answers[0].effect).items.map((r) => r.name)).toEqual(["Lanche da casa"]);
    const kept = answer(next, q, q.answers[1].effect);
    expect(askNow(askShop(kept, shop)).filter((x) => x.kind === "addon")).toEqual([]);
  });
  it("só parte já existe: pergunta do que ela tem e, à parte, do resto", () => {
    const base = work({ items: [...list().items, row("r3", "Molho verde", "Molhos", { price: "4,00" })], groups: [] });
    const next = askShop({ ...base, questions: photoDoubts(base, { hints: [{ kind: "addon", rows: ["r1", "r2", "r3"] }] }).questions }, shop);
    expect(askNow(next).filter((q) => q.kind === "addon").map((q) => q.text)).toEqual(["Estes 2 itens já são adicionais em “Molhos”. Deixar assim?", "“Molho verde” R$\u00a04,00 é adicional ou se vende sozinho?"]);
  });
  it("sem nada igual, a lista fica como está", () => {
    const w = work();
    expect(askShop(w, shop)).toBe(w);
  });
});

describe("o que falta antes de preencher", () => {
  it("o que falta já é uma pergunta: ela vem antes do campo", () => {
    const base = work({ items: [row("r0", "Lanche da casa", "Lanches"), row("r1", "Lanche duplo", "Lanches", { price: "" }), row("r2", "X", "Lanches")], groups: [] });
    const w = { ...base, questions: photoDoubts(base).questions };
    const first = answerFirst(askNow(w), ["r1", "r2"]);
    expect(first.map((q) => q.text)).toEqual(["Quanto custa “Lanche duplo”?"]);
    // respondida, sobra só o que se corrige na linha
    const next = answer(w, first[0], first[0].answers[0].effect);
    expect(answerFirst(askNow(next), ["r2"])).toEqual([]);
  });
  it("adicional ou produto vem sempre; a pergunta de quem não falta nada não segura", () => {
    const base = work({ groups: [group("g0", "Adicionais do lanche", { unsure: true })], items: [...work().items, row("r4", "Lanche duplo", "Lanches", { price: "20,00", alt: "22,00" })] });
    const w = { ...base, questions: photoDoubts(base).questions };
    expect(askNow(w).length).toBeGreaterThan(1);
    expect(answerFirst(askNow(w), []).map((q) => q.kind)).toEqual(["addon"]);
  });
  it("vários itens sem preço: a pergunta que vale para todos", () => {
    const base = work({ items: ["a", "b", "c", "d"].map((k) => row(k, `Prato ${k}`, "Pratos", { price: "" })), groups: [] });
    expect(answerFirst(photoDoubts(base).questions, ["c"])).toHaveLength(1);
  });
});

describe("linhas que chegam pela metade", () => {
  it("sem nome diz que falta o nome, e não vira adicional sem ele", () => {
    expect([rowProblem(row("a", " ", "S")), rowProblem(row("a", "", "S", { price: "" })), rowProblem(row("a", "X", "S")), rowProblem(row("a", "Pão", "S", { price: "" }))]).toEqual(["Falta o nome", "Falta o nome", "Nome curto", "Falta o preço"]);
    expect([couldBeAddon(row("a", " ", "S")), couldBeAddon(row("a", "Ovo", "S"))]).toEqual([false, true]);
  });
  it("dois preços: escolher na linha fecha a pergunta e a marca", () => {
    const base = work({ items: [row("r0", "Lanche da casa", "Lanches", { alt: "24,00", unsure: true })], groups: [] });
    const w = { ...base, questions: photoDoubts(base).questions };
    expect(askNow(w)).toHaveLength(1);
    const next = pickPrice(w, "r0", "24,00");
    expect(next.items[0]).toMatchObject({ price: "24,00", unsure: false });
    expect(next.items[0].alt).toBeUndefined();
    expect([askNow(next).length, rowNotes(next, "food").size, next.kept]).toEqual([0, 0, ["r0"]]);
  });
});

describe("depois de “São adicionais”", () => {
  it("diz em quantos itens o grupo entrou", () => {
    const base = work({ groups: [], items: [row("r0", "Lanche da casa", "Lanches"), row("r1", "Lanche simples", "Lanches"), row("r2", "Adicional de queijo", "Adicionais", { price: "4,00" })] });
    const [q] = photoDoubts(base).questions;
    const next = answer({ ...base, questions: [q] }, q, q.answers[0].effect);
    expect(landedIn(base, next)).toEqual({ group: next.groups[0].key, text: "“Adicionais” vale em 2 itens.", items: 2 });
    expect(landedIn(next, removeRow(next, "r0"))).toBeNull();
    expect(landedIn(base, base)).toBeNull();
  });
  it("sem nenhum item, diz que falta escolher", () => {
    const base = work({ groups: [], items: [row("r2", "Adicional de queijo", "Adicionais", { price: "4,00" })] });
    const next = toGroup(base, ["r2"], { name: "Molhos" }).work;
    expect(landedIn(base, next)).toMatchObject({ text: "Falta dizer em quais itens “Molhos” vale.", items: 0 });
  });
});

it("pergunta que fala de vários grupos: um por um passa por todos", () => {
  const base = work({ items: [row("r0", "Lanche da casa", "Lanches"), row("r1", "Pizza da casa", "Pizzas")], groups: [group("g0", "Proteínas", { unsure: true }), group("g1", "Molhos", { unsure: true })] });
  const q = photoDoubts(base).questions.find((x) => x.kind === "where")!;
  expect(groupsOf(base, q)).toEqual(["g0", "g1"]);
  expect(groupsOf({ groups: [base.groups[0]] }, q)).toEqual(["g0"]);
});

describe("produtos soltos na loja", () => {
  it("todos desmarcados: diz que é para marcar os que devem sair", () => {
    expect(looseText(3, 0)).toEqual({ title: "Algum destes produtos virou adicional?", text: "Na foto eles são escolhas dentro de um item. Marque só os que devem sair da loja. Os outros continuam à venda sozinhos." });
    expect(looseText(1, 0).text).toContain("Marque se ele deve sair da loja");
  });
  it("só parte marcada: diz o que acontece com os outros", () => {
    expect(looseText(3, 1)).toEqual({ title: "Tirar da loja o produto que virou adicional", text: expect.stringContaining("Os desmarcados continuam à venda sozinhos.") });
    expect(looseText(3, 3)).toEqual({ title: "Tirar da loja os 3 produtos que viraram adicionais", text: expect.not.stringContaining("desmarcados") });
  });
});

it("estoque contado tem pergunta própria; as outras ficam com a de sempre", () => {
  expect(sureText("“Bacon” tem estoque contado. Como adicional, o app não conta a quantidade: quando acabar, você marca que acabou.")).toEqual({ title: "Parar de contar o estoque?", yes: "Sim, virar adicional" });
  expect(sureText("Pizza vai sair de graça: o valor dele está nas escolhas de “Tamanho”.")).toBeNull();
});

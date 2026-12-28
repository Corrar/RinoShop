/** Início do admin: textos e contas sem banco. */
import { describe, expect, it } from "vitest";
import {
  compareText,
  firstMove,
  greeting,
  homePeriod,
  isOverdue,
  moneyView,
  moveCount,
  moveDays,
  moveDayText,
  moveTotal,
  namesText,
  silentMessage,
  splitTodo,
  storesText,
  todoItems,
  weekMood,
  type AdminTodo,
  type Movement,
  type SilentStore,
} from "@/lib/admin-home";

/** troca o espaço duro do valor em reais por um comum, só para ler melhor */
const plain = <T,>(v: T): T => JSON.parse(JSON.stringify(v).replace(/\u00a0/g, " "));

const day = (i: number) => new Date(Date.UTC(2026, 10, 29 + i)).toISOString().slice(0, 10);
/** 30 dias até 28/12/2026; `last` preenche os últimos */
function movement(last: Partial<Record<"visits" | "contacts" | "orders", number>>[], previous: Partial<Movement["previous"]> = {}): Movement {
  const days = Array.from({ length: 30 }, (_, i) => ({ day: day(i), visits: 0, contacts: 0, orders: 0, ...last[i - (30 - last.length)] }));
  return { days, previous: { 7: null, 30: null, ...previous } };
}
const counts = (visits: number, contacts = 0, orders = 0) => ({ visits, contacts, orders });

const EMPTY: AdminTodo = {
  silent: [],
  claims: { count: 0, amount: 0 },
  approvals: { count: 0, names: [], firstId: null, minutes: 0 },
  promos: { count: 0, names: [] },
  couriers: 0,
  reports: 0,
  photos: 0,
  empty: { count: 0, names: [] },
  stalled: { count: 0, days: 14 },
  wanted: null,
};
const quiet = (id: string, data: Partial<SilentStore> = {}): SilentStore => ({ id, name: `Loja ${id}`, whatsapp: "18999990000", orders: 1, quotes: 0, minutes: 45, ...data });

describe("miúdos", () => {
  it("período da URL: link antigo do Caixa abre em 7 dias", () => {
    expect(["30d", "7d", "mes", "12m", undefined, ["30d"]].map(homePeriod)).toEqual(["30d", "7d", "7d", "7d", "7d", "7d"]);
  });

  it("saudação no relógio de Rinópolis, não no do servidor", () => {
    const at = (utc: string) => greeting(new Date(`2026-12-28T${utc}:00Z`));
    expect([at("02:59"), at("07:59"), at("08:00"), at("14:59"), at("15:00"), at("20:59"), at("21:00")]).toEqual([
      "Boa noite", "Boa noite", "Bom dia", "Bom dia", "Boa tarde", "Boa tarde", "Boa noite",
    ]);
  });

  it("nomes", () => {
    expect(namesText([], 0)).toBe("");
    expect(namesText(["A"], 1)).toBe("A");
    expect(namesText(["A", "B"], 2)).toBe("A e B");
    expect(namesText(["A", "B"], 5)).toBe("A, B e mais 3");
    expect(namesText([], 3)).toBe("");
  });
});

describe("para resolver", () => {
  it("tolerância: 30 minutos no pedido, um dia no orçamento e no que pode esperar", () => {
    const late = (kind: "order" | "quote", minutes: number, canWait = false) => isOverdue({ kind, minutes, canWait });
    expect([late("order", 29), late("order", 30), late("order", 1439, true), late("order", 1440, true)]).toEqual([false, true, false, true]);
    expect([late("quote", 1439), late("quote", 1440)]).toEqual([false, true]);
  });

  it("nada esperando: lista vazia", () => {
    expect(todoItems(EMPTY)).toEqual([]);
  });

  it("loja sem resposta: com WhatsApp, a mensagem vai pronta; sem, abre a loja", () => {
    const items = todoItems({ ...EMPTY, silent: [quiet("1", { orders: 2, quotes: 1, minutes: 125 }), quiet("2", { whatsapp: null })] });
    expect(items[0]).toMatchObject({ title: "Loja 1 não respondeu", hint: "2 pedidos e 1 orçamento · há 2 h 5 min", action: "Chamar", urgent: true });
    expect(items[0].href).toMatch(/^https:\/\/(wa\.me|api\.whatsapp\.com)\//);
    expect(decodeURIComponent(items[0].href)).toContain(silentMessage(quiet("1", { orders: 2, quotes: 1 })));
    expect(items[1]).toMatchObject({ href: "/admin/lojas/2" });
    expect(items[1]).not.toHaveProperty("action");
    const long = todoItems({ ...EMPTY, silent: [quiet("4", { name: "Supermercado e Atacarejo Família de Exemplo" })] })[0];
    expect(long.title).toBe("Supermercado e Atacarejo Família de… não respondeu");
    expect(decodeURIComponent(long.href)).toContain("Família de Exemplo!");
  });

  it("duas lojas sem resposta no topo; as outras vêm depois do que só a dona resolve, e nenhuma some", () => {
    const items = todoItems({ ...EMPTY, silent: ["1", "2", "3", "4"].map((id) => quiet(id)), reports: 1, empty: { count: 1, names: ["Loja A"] } });
    expect(items.map((i) => i.id)).toEqual(["silent-1", "silent-2", "reports", "silent-3", "silent-4", "empty"]);
  });

  it("uma loja para aprovar abre a loja; várias, a fila", () => {
    const one = todoItems({ ...EMPTY, approvals: { count: 1, names: ["Loja A"], firstId: "a", minutes: 130 } })[0];
    expect(one).toMatchObject({ title: "1 loja para aprovar", hint: "Loja A · chegou há 2 h 10 min", href: "/admin/lojas/a" });
    const many = todoItems({ ...EMPTY, approvals: { count: 3, names: ["Loja A", "Loja B"], firstId: "a", minutes: 130 } })[0];
    expect(many).toMatchObject({ title: "3 lojas para aprovar", hint: "Loja A, Loja B e mais 1", href: "/admin/lojas?status=PENDING" });
  });

  it("denúncia e foto numa linha só", () => {
    const title = (reports: number, photos: number) => todoItems({ ...EMPTY, reports, photos })[0].title;
    expect([title(1, 0), title(0, 2), title(1, 2)]).toEqual(["1 denúncia para ver", "2 fotos para conferir", "1 denúncia e 2 fotos"]);
  });

  it("loja parada só aparece quando não há loja sem produto", () => {
    const stalled = { count: 3, days: 14 };
    expect(todoItems({ ...EMPTY, stalled }).map((i) => [i.title, i.hint])).toEqual([["3 lojas paradas", "Nenhum pedido em 14 dias"]]);
    expect(todoItems({ ...EMPTY, stalled, empty: { count: 1, names: ["Loja A"] } }).map((i) => i.key)).toEqual(["empty"]);
  });

  it("o que procuram, com e sem cidade", () => {
    const item = (city: string | null) => todoItems({ ...EMPTY, wanted: { label: "Padaria", people: 9, city } })[0];
    expect(item("Piacatu")).toMatchObject({ title: "9 pessoas procuraram padaria", hint: "Não acharam em Piacatu. Convide uma loja", urgent: false });
    expect(item(null).hint).toBe("Não acharam no app. Convide uma loja");
  });

  it("até cinco à vista; com seis, quatro e o resto escondido", () => {
    const items = todoItems({ ...EMPTY, silent: [quiet("1"), quiet("2")], claims: { count: 1, amount: 100 }, couriers: 1, reports: 1, wanted: { label: "x", people: 2, city: null } });
    expect(items).toHaveLength(6);
    const size = (n: number) => { const s = splitTodo(items.slice(0, n)); return [s.shown.length, s.more.length]; };
    expect([size(0), size(4), size(5), size(6)]).toEqual([[0, 0], [4, 0], [5, 0], [4, 2]]);
  });
});

describe("movimento", () => {
  it("soma só o período escolhido e abre no primeiro número que não é zero", () => {
    const m = movement([{ visits: 100 }, {}, {}, {}, {}, {}, {}, { orders: 2 }]);
    expect(moveDays(m, 7)).toHaveLength(7);
    expect([moveTotal(m, "visits", 7), moveTotal(m, "visits", 30), moveTotal(m, "orders", 7)]).toEqual([0, 100, 2]);
    expect([firstMove(m, 7), firstMove(m, 30), firstMove(movement([]), 7)]).toEqual(["orders", "visits", "visits"]);
  });

  it("comparação em palavras: porcentagem só com base que preste", () => {
    const say = (now: number, before: number | null, range: 7 | 30 = 7) => {
      const t = compareText(movement([{ visits: now }], { [range]: before == null ? null : counts(before) }), "visits", range);
      return [t.strong, t.rest].filter(Boolean).join(" ");
    };
    expect(say(16, 4)).toBe("12 a mais que na semana anterior");
    expect(say(44, 30)).toBe("47% a mais que na semana anterior");
    expect(say(15, 30, 30)).toBe("50% a menos que nos 30 dias antes");
    expect(say(4, 4)).toBe("Igual à semana anterior");
    expect(say(1001, 1000, 30)).toBe("Quase igual aos 30 dias antes");
    expect(say(3, 0)).toBe("Antes não teve nenhuma");
    expect(say(3, null)).toBe("Ainda sem comparação");
    expect(say(0, 0)).toBe("Nenhuma visita em 7 dias");
    expect(say(0, null)).toBe("Nenhuma visita em 7 dias");
    expect(say(0, 1)).toBe("Nenhuma em 7 dias. Antes foi 1");
    expect(say(0, 3)).toBe("Nenhuma em 7 dias. Antes foram 3");
  });

  it("dia tocado no gráfico", () => {
    const today = day(29); // segunda, 28/12
    const text = (i: number, orders: number) => Object.values(moveDayText({ day: day(i), ...counts(0, 0, orders) }, "orders", today)).join(" ");
    expect([text(29, 1), text(28, 2), text(27, 0), text(23, 1), text(22, 1)]).toEqual(["Hoje 1 pedido", "Ontem 2 pedidos", "Sábado nenhum pedido", "Terça 1 pedido", "21 de dez 1 pedido"]);
    expect(moveCount("visits", 1234)).toBe("1.234 visitas");
  });

  it("resumo da semana: diferença pequena é acaso, e sem base a linha some", () => {
    const mood = (visits: number, orders: number, before: [number, number] | null) =>
      weekMood(movement([{ visits, orders }], { 7: before && counts(before[0], 0, before[1]) }));
    expect(mood(10, 1, null)).toBeNull();
    expect(mood(0, 0, [0, 0])).toBeNull();
    expect(mood(101, 3, [100, 2])).toBe("Semana parecida com a anterior");
    expect(mood(120, 4, [100, 2])).toBe("Semana melhor que a anterior");
    expect(mood(80, 0, [100, 2])).toBe("Semana mais fraca que a anterior");
    expect([mood(120, 2, [100, 2]), mood(80, 2, [100, 2])]).toEqual(["Mais visitas nesta semana", "Menos visitas nesta semana"]);
    // visitas caíram pouco (9%) e os pedidos subiram: "semana melhor" brigaria com o cartão de baixo
    expect([mood(91, 5, [100, 0]), mood(100, 0, [100, 5])]).toEqual(["Mais pedidos nesta semana", "Menos pedidos nesta semana"]);
    expect(mood(120, 0, [100, 2])).toBe("Mais visitas, menos pedidos");
    expect(mood(80, 4, [100, 2])).toBe("Menos visitas, mais pedidos");
  });
});

describe("lojas e dinheiro", () => {
  it("lojas", () => {
    const top = [{ id: "a", name: "Loja A", logoUrl: null, brandColor: "", visits: 1, orders: 0 }];
    expect(storesText({ live: 10, fresh: 2, top })).toEqual({ title: "10 lojas no ar", hint: "2 novas · mais visitadas em 7 dias" });
    expect(storesText({ live: 1, fresh: 0, top: [] })).toEqual({ title: "1 loja no ar", hint: "Sem visitas em 7 dias" });
    expect(storesText({ live: 0, fresh: 0, top: [] }).title).toBe("Nenhuma loja no ar");
  });

  it("sem receita, uma linha; com receita, três números que fecham a conta", () => {
    const view = (entered: number, out: number, receivable = 0) => plain(moneyView({ month: "dezembro", in: entered, out, receivable }));
    expect(view(0, 0)).toEqual({ title: "Nada entrou nem saiu", hint: "Dezembro", cells: [] });
    expect(view(0, 4890, 12000)).toEqual({ title: "Saiu R$ 48,90", hint: "Nada entrou em dezembro ainda · R$ 120,00 a receber", cells: [] });
    expect(view(5000, 9000).cells).toEqual([{ label: "Entrou", value: "R$ 50,00" }, { label: "Saiu", value: "R$ 90,00" }, { label: "Faltou", value: "R$ 40,00" }]);
    // arredonda antes de subtrair: 1.001 menos 200 é 801 também na tela
    expect(view(100_050, 19_960).cells.map((c) => c.value)).toEqual(["R$ 1.001", "R$ 200", "R$ 801"]);
  });
});

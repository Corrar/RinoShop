/** Quadro de Pedidos nas palavras de cada loja: colunas, vazios, primeira aba e o passo de agora. */
import { describe, expect, it } from "vitest";
import { boardColumns, boardWords, firstTab, nextStep, shownColumns, stageTitle, whenText, type BoardWords } from "@/components/painel/order-words";
import type { BoardOrder } from "@/lib/orders";

const shop = boardWords({});
const cook = boardWords({ preorder: true });
const chair = boardWords({ service: true, agenda: true });
const health = boardWords({ service: true, agenda: true, health: true });
const gym = boardWords({ service: true, agenda: true, teaches: true });
const fix = boardWords({ service: true });
const titles = (w: BoardWords) => boardColumns(w).map((c) => c.title);

describe("palavras da profissão", () => {
  it("cada loja chama o que chega pelo nome dela", () => {
    expect([shop, cook, chair, health, gym, fix].map((w) => w.one)).toEqual(["pedido", "encomenda", "agendamento", "consulta", "aula", "serviço"]);
  });
  it("as colunas concordam com a palavra", () => {
    expect(titles(shop)).toEqual(["Novos", "Em preparo", "Prontos"]);
    expect(titles(cook)).toEqual(["Novas", "Para fazer", "Prontas"]);
    expect(titles(chair)).toEqual(["Novos", "Confirmados", "Atendendo"]);
    expect(titles(health)).toEqual(["Novas", "Confirmadas", "Atendendo"]);
  });
  it("a situação também concorda: consulta confirmada, encomenda pronta", () => {
    const at = (w: BoardWords, status: string) => stageTitle({ status, mode: "PICKUP", preferredSlot: null, leadTimeDays: null, items: [] } as unknown as BoardOrder, w);
    expect(["NEW", "ACCEPTED", "COMPLETED"].map((s) => at(health, s))).toEqual(["Aguardando a loja", "Confirmada", "Concluída"]);
    expect([at(cook, "READY"), at(cook, "COMPLETED"), at(shop, "READY"), at(chair, "ACCEPTED")]).toEqual(["Pronta para retirar", "Retirada", "Pronto para retirar", "Confirmado"]);
  });
  it("o vazio diz o que falta, sem falar de cozinha no serviço", () => {
    expect(boardColumns(shop)[0].empty).toBe("Nenhum pedido novo");
    expect(boardColumns(cook)[0].empty).toBe("Nenhuma encomenda nova");
    expect(boardColumns(chair)[0].empty).toBe("Nenhum agendamento novo");
    for (const w of [chair, health, gym, fix]) for (const c of boardColumns(w)) expect(`${c.title} ${c.empty}`).not.toMatch(/prepar|pront|cozinha|retir/i);
  });
  it("papel só para quem usa: agenda e saúde não veem a impressora", () => {
    expect([shop, cook, fix].map((w) => w.paper)).toEqual([true, true, true]);
    expect([chair, health, gym].map((w) => w.paper)).toEqual([false, false, false]);
  });
});

describe("abas do quadro", () => {
  const n = (NEW = 0, ACCEPTED = 0, READY = 0) => ({ NEW, ACCEPTED, READY });
  const keys = (w: BoardWords, c: ReturnType<typeof n>) => shownColumns(w, c).map((x) => x.key);
  it("em serviço, a terceira coluna só existe com alguém nela", () => {
    expect(keys(chair, n(1, 2))).toEqual(["NEW", "ACCEPTED"]);
    expect(keys(chair, n(0, 0, 1))).toEqual(["NEW", "ACCEPTED", "READY"]);
    expect(keys(shop, n(1))).toEqual(["NEW", "ACCEPTED", "READY"]);
  });
  it("abre onde há algo a fazer, e o endereço manda", () => {
    expect(firstTab(n(1, 2))).toBe("NEW");
    expect(firstTab(n(0, 2, 1))).toBe("ACCEPTED");
    expect(firstTab(n(0, 0, 1))).toBe("READY");
    expect(firstTab(n())).toBe("NEW");
    expect(firstTab(n(1, 2), "ACCEPTED")).toBe("ACCEPTED");
  });
});

const TZ = "America/Sao_Paulo";
const now = Date.parse("2026-12-28T12:00:00-03:00");
const order = (over: object = {}) =>
  ({
    id: "o1", number: 7, status: "NEW", items: [], mode: null, preferredSlot: null, slotMinutes: null, leadTimeDays: null, etaMinutes: null, tz: TZ, fail: null, handoff: null, courier: null, courierId: null,
    createdAt: "2026-12-28T14:57:00.000Z", movedAt: null, acceptedAt: null, readyAt: null, ...over,
  }) as unknown as BoardOrder;
const weighed = [{ name: "Bolo", qty: 1, unitPrice: 1, options: [], measure: { unit: "kg", asked: 2000, amount: 2000, rate: 100, weigh: true } }];

describe("o que fazer agora", () => {
  const step = (o: object, w: BoardWords) => nextStep(order(o), w, now);
  it("aceitar, com a palavra da loja", () => {
    expect(step({}, shop)).toMatchObject({ label: "Aceitar pedido", to: "ACCEPTED", strong: true });
    expect(step({}, chair)).toMatchObject({ label: "Aceitar agendamento" });
    expect(step({}, health)).toMatchObject({ label: "Aceitar consulta" });
    // um bolo por encomenda no meio do cardápio, e o pedido agendado com a loja fechada
    expect(step({ leadTimeDays: 2 }, shop)).toMatchObject({ label: "Aceitar encomenda" });
    expect(step({ preferredSlot: "2026-12-28|19:00" }, shop)).toMatchObject({ label: "Aceitar agendamento" });
  });
  it("serviço conclui direto do aceito, e pergunta antes da hora", () => {
    const at = (slot: string | null, mode: string | null = null) => step({ status: "ACCEPTED", preferredSlot: slot, slotMinutes: slot?.includes(":") ? 60 : null, mode }, chair);
    expect(at("2026-12-28|11:30")).toEqual({ label: "Concluir", to: "COMPLETED", strong: true });
    expect(at("2026-12-28|15:00")).toEqual({ label: "Concluir", to: "COMPLETED", strong: false, ask: true });
    expect(at("2026-12-28|MORNING")).toEqual({ label: "Concluir", to: "COMPLETED", strong: false });
    // à noite ainda não chegou: um toque sem querer não conclui
    expect(at("2026-12-28|EVENING")).toEqual({ label: "Concluir", to: "COMPLETED", strong: false, ask: true });
    expect(at("2026-12-27|MORNING")).toEqual({ label: "Concluir", to: "COMPLETED", strong: true });
    expect(at(null)).toEqual({ label: "Concluir", to: "COMPLETED", strong: false });
  });
  it("atendimento de outro dia não pede nada no cartão; no pedido aberto dá para concluir, com pergunta", () => {
    const o = { status: "ACCEPTED", preferredSlot: "2026-12-30|MORNING" };
    expect(step(o, chair)).toBeNull();
    expect(nextStep(order(o), chair, now, true)).toMatchObject({ label: "Concluir", ask: true });
  });
  it("quem vai até o cliente avisa que saiu; passou da hora, conclui", () => {
    const o = { status: "ACCEPTED", mode: "DELIVERY", slotMinutes: 60 };
    expect(step({ ...o, preferredSlot: "2026-12-28|13:00" }, fix)).toEqual({ label: "Estou a caminho", to: "READY", strong: false });
    expect(step({ ...o, preferredSlot: "2026-12-28|11:00" }, fix)).toMatchObject({ label: "Concluir", to: "COMPLETED" });
    expect(step({ ...o, status: "READY", preferredSlot: null }, fix)).toMatchObject({ label: "Concluir", to: "COMPLETED", strong: true });
  });
  it("loja segue em dois passos, e o que falta pesar nunca pula a balança", () => {
    expect(step({ status: "ACCEPTED", mode: "PICKUP" }, shop)).toMatchObject({ label: "Pronto para retirar", to: "READY" });
    expect(step({ status: "ACCEPTED", mode: "DELIVERY" }, shop)).toMatchObject({ label: "Saiu para entrega", to: "READY" });
    expect(step({ status: "ACCEPTED", mode: null }, shop)).toMatchObject({ label: "Está pronto", to: "READY" });
    expect(step({ status: "READY", mode: "DELIVERY" }, shop)).toMatchObject({ label: "Marcar como entregue", to: "COMPLETED" });
    expect(step({ status: "ACCEPTED", items: weighed }, chair)).toMatchObject({ to: "READY" });
  });
});

describe("o tempo no cartão", () => {
  const when = (o: object, w = shop) => whenText(order(o), w, now);
  it("novo: há quanto tempo espera", () => {
    expect(when({})).toEqual({ text: "há 3 min", late: false });
    expect(when({ createdAt: "2026-12-28T14:00:00.000Z" })).toEqual({ text: "há 1h", late: true });
  });
  it("aceito com previsão: a hora combinada, não a conta", () => {
    const o = { status: "ACCEPTED", acceptedAt: "2026-12-28T14:50:00.000Z", etaMinutes: 30 };
    expect(when(o)).toEqual({ text: "até 12:20", late: false });
    expect(when({ ...o, acceptedAt: "2026-12-28T14:10:00.000Z" })).toEqual({ text: "passou das 11:40", late: true });
  });
  it("confirmado e no prazo fica quieto; o dia passou, falta concluir", () => {
    const o = { status: "ACCEPTED", acceptedAt: "2026-12-26T12:00:00.000Z" };
    expect(when({ ...o, preferredSlot: "2026-12-29|MORNING" }, chair)).toBeNull();
    expect(when({ ...o, preferredSlot: "2026-12-27|MORNING" }, chair)).toEqual({ text: "Falta concluir", late: true });
    expect(when({ ...o, preferredSlot: "2026-12-28|11:30", slotMinutes: 60 }, chair)).toEqual({ text: "Atendendo agora", late: false });
  });
});

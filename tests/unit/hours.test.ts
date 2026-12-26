import { describe, expect, it } from "vitest";
import { CLOSED_WEEK, closedByHours, hoursRow, neverOpens, NO_HOURS_LABEL, openState, untilText } from "@/lib/hours";
import { storeClosedMessage } from "@/lib/orders";

/** horário de Rinópolis (UTC-3) */
const at = (iso: string) => new Date(`${iso}-03:00`);
// 14/12/2026 é segunda-feira (1)
const MON = "2026-12-14";
const hours = JSON.stringify({
  "1": [["08:00", "12:00"], ["14:00", "18:00"]],
  "2": [["08:00", "18:00"]],
  "5": [["18:00", "02:00"]],
});

describe("openState", () => {
  it("aberta dentro do turno", () => {
    expect(openState(hours, at(`${MON}T09:30`))).toEqual({ open: true, label: "Aberto até 12:00" });
  });

  it("no intervalo do almoço diz quando reabre", () => {
    expect(openState(hours, at(`${MON}T13:00`))).toEqual({ open: false, label: "Abre hoje às 14:00" });
  });

  it("fechou: próximo dia com horário", () => {
    expect(openState(hours, at(`${MON}T19:00`))).toEqual({ open: false, label: "Abre amanhã às 08:00" });
  });

  it("mais de um dia sem turno: diz o dia por extenso", () => {
    // terça 19:00 → próxima é sexta (não "sex")
    expect(openState(hours, at("2026-12-15T19:00"))).toEqual({ open: false, label: "Abre sexta às 18:00" });
  });

  it("turno que vira a madrugada (sex 18:00–02:00)", () => {
    expect(openState(hours, at("2026-12-18T23:00")).open).toBe(true); // sexta
    expect(openState(hours, at("2026-12-19T01:30")).open).toBe(true); // sábado de madrugada
    expect(openState(hours, at("2026-12-19T02:30")).open).toBe(false);
  });

  it("o fim do turno já é fechado", () => {
    expect(openState(hours, at(`${MON}T18:00`)).open).toBe(false);
  });

  it("sem horário cadastrado", () => {
    expect(openState("{}", at(`${MON}T10:00`))).toEqual({ open: false, label: NO_HOURS_LABEL });
    expect(openState(null)).toEqual({ open: false, label: NO_HOURS_LABEL });
    expect(closedByHours({ open: false, openLabel: NO_HOURS_LABEL })).toBe(false);
    expect(closedByHours({ open: false, openLabel: "Abre hoje às 14:00" })).toBe(true);
  });
});

describe("todos os dias fechados não é o mesmo que horário não informado", () => {
  const closed = JSON.stringify(CLOSED_WEEK);

  it("fechada a semana toda: conta como fechada e recusa o pedido", () => {
    const state = openState(closed, at(`${MON}T10:00`));
    expect(state).toEqual({ open: false, label: "Sem previsão para abrir" });
    expect(closedByHours({ open: state.open, openLabel: state.label })).toBe(true);
    expect(storeClosedMessage(closed, at(`${MON}T10:00`))).toBe("A loja está fechada agora. Sem previsão para abrir. Seu carrinho fica guardado.");
  });

  it("neverOpens: só a semana inteira desligada pelo lojista", () => {
    expect(neverOpens(closed)).toBe(true);
    for (const raw of ["{}", "", null, undefined, hours]) expect(neverOpens(raw)).toBe(false);
  });
});

describe("storeClosedMessage (bloqueio de pedido)", () => {
  it("aberta: sem bloqueio", () => {
    expect(storeClosedMessage(hours, at(`${MON}T10:00`))).toBeNull();
  });

  it("fechada: diz quando abre", () => {
    expect(storeClosedMessage(hours, at(`${MON}T13:00`))).toBe(
      "A loja está fechada agora. Ela abre hoje às 14:00. Seu carrinho fica guardado.",
    );
  });

  it("sem horário cadastrado não bloqueia", () => {
    expect(storeClosedMessage("{}", at(`${MON}T03:00`))).toBeNull();
  });
});

describe("aberto 24 horas", () => {
  it("abre e fecha no mesmo horário vale o dia todo", async () => {
    const { hoursSchema } = await import("@/components/painel/schemas");
    const parsed = hoursSchema.parse(JSON.stringify({ "1": [["00:00", "00:00"]] }));
    expect(parsed).toEqual({ "1": [["00:00", "00:00"]] });
    const raw = JSON.stringify(parsed);
    // segunda 23:59 e 00:00: aberto; terça (sem horário): fechado
    expect(openState(raw, new Date("2026-12-14T23:59:00-03:00"))).toEqual({ open: true, label: "Aberto 24 horas" });
    expect(openState(raw, new Date("2026-12-14T00:00:00-03:00")).open).toBe(true);
    expect(openState(raw, new Date("2026-12-15T10:00:00-03:00")).open).toBe(false);
  });

  it("par igual ao lado de outro turno é recusado, sem apagar o horário de verdade", async () => {
    const { hoursSchema } = await import("@/components/painel/schemas");
    const r = hoursSchema.safeParse(JSON.stringify({ "5": [["18:00", "23:00"], ["23:00", "23:00"]] }));
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].message).toContain("Sexta");
    // dois turnos de verdade seguem valendo, em ordem
    expect(hoursSchema.parse(JSON.stringify({ "5": [["18:00", "23:00"], ["11:00", "14:00"]] }))).toEqual({
      "5": [["11:00", "14:00"], ["18:00", "23:00"]],
    });
  });
});

describe("lojas sem horário não são 'fechadas'", () => {
  const s = (id: string, open: boolean, openLabel: string) => ({ id, open, openLabel });
  it("separa abertas, sem horário e fechadas pelo horário, sem mudar a ordem de cada grupo", async () => {
    const { groupByOpen } = await import("@/lib/hours");
    const g = groupByOpen([
      s("a", false, NO_HOURS_LABEL),
      s("b", true, "Aberto até 18:00"),
      s("c", false, "Abre amanhã às 08:00"),
      s("d", false, NO_HOURS_LABEL),
      s("e", true, "Aberto 24 horas"),
    ]);
    expect(g.open.map((x) => x.id)).toEqual(["b", "e"]);
    expect(g.unknown.map((x) => x.id)).toEqual(["a", "d"]);
    expect(g.closed.map((x) => x.id)).toEqual(["c"]);
  });
  it("closedByHours: sem horário não conta como fechada", () => {
    expect(closedByHours({ open: false, openLabel: NO_HOURS_LABEL })).toBe(false);
  });
});

describe("nextShift (botão Intervalo)", () => {
  it("sugere o turno seguinte, sem passar das 23:00", async () => {
    const { nextShift } = await import("@/components/painel/hours-shift");
    expect(nextShift([["08:00", "12:00"]])).toEqual(["13:00", "17:00"]);
    expect(nextShift([["18:00", "21:30"]])).toEqual(["22:00", "23:00"]);
  });

  it("dia que fecha tarde ou de madrugada: sugere antes de abrir, nunca um par igual", async () => {
    const { nextShift } = await import("@/components/painel/hours-shift");
    expect(nextShift([["18:00", "23:00"]])).toEqual(["13:00", "17:00"]);
    expect(nextShift([["18:00", "22:15"]])).toEqual(["13:00", "17:00"]);
    expect(nextShift([["19:00", "02:00"]])).toEqual(["14:00", "18:00"]);
    // o dia já está tomado, ou é 24 horas: não oferece
    expect(nextShift([["08:00", "23:00"]])).toBeNull();
    expect(nextShift([["11:00", "14:00"], ["18:00", "23:00"]])).toBeNull();
    expect(nextShift([["00:00", "00:00"]])).toBeNull();
  });
});

describe("linha de horário na página da loja", () => {
  const shop = (open: boolean, openLabel: string, over: { acceptingOrders?: boolean; garage?: boolean } = {}) => ({ open, openLabel, acceptingOrders: true, ...over });

  it("pedidos pausados aparecem também na loja que não informou o horário", () => {
    expect(hoursRow(shop(false, NO_HOURS_LABEL, { acceptingOrders: false }))).toBe("paused");
    expect(hoursRow(shop(true, "Aberto até 22:00", { acceptingOrders: false }))).toBe("paused");
    // fechada pelo horário: o aviso dela já diz quando abre
    expect(hoursRow(shop(false, "Abre hoje às 14:00", { acceptingOrders: false }))).toBe("other");
    // garagem não recebe pedido pelo app: a pausa não interessa a quem visita
    expect(hoursRow(shop(true, "Aberto até 22:00", { acceptingOrders: false, garage: true }))).toBe("open");
  });
  it("recebendo pedidos: aberta, ou só os horários", () => {
    expect(hoursRow(shop(true, "Aberto 24 horas"))).toBe("open");
    expect(hoursRow(shop(false, NO_HOURS_LABEL))).toBe("other");
    expect(hoursRow(shop(false, "Abre amanhã às 08:00"))).toBe("other");
  });
  it("depois de 'Aberta agora' vem só até quando, sem repetir o 'Aberto'", () => {
    const at = (raw: unknown) => untilText(openState(JSON.stringify(raw), new Date(`${MON}T10:00:00-03:00`)).label);
    expect(at({ "1": [["08:00", "18:30"]] })).toBe("até 18:30");
    expect(at({ "1": [["00:00", "00:00"]] })).toBe("24 horas");
  });
});

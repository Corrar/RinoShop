/** Tela de acompanhamento enquanto a loja não aceita: o que ela diz com a loja aberta e fechada. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { measureOption } from "@/lib/measure";

vi.mock("@/app/(site)/pedido/[id]/actions", () => ({ amIWatching: null, cancelMyOrder: null, moveMyOrder: null, unwatchMyOrder: null, watchMyOrder: null }));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh() {} }) }));

const { OrderTracker, clockRuns } = await import("@/components/site/order-tracker");

type Props = Parameters<typeof OrderTracker>[0];
const nightly = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [["08:00", "22:00"]]])));
const ALARM = "A loja ainda não viu seu pedido";
const SOON = "vai confirmar em instantes";
const CLOSED = "A loja está fechada agora e confirma quando abrir";

/** `at` = agora; o pedido foi feito `ago` minutos antes. Quinta, 17/12/2026 */
function screen(at: string, ago: number, { hours = nightly, snap = {}, mode = "PICKUP", more = {}, store = {} }: { hours?: string; snap?: Partial<Props["initial"]>; mode?: string; more?: Partial<Props["order"]>; store?: Partial<Props["order"]["store"]> } = {}) {
  const now = new Date(at).getTime();
  const createdAt = new Date(now - ago * 60_000).toISOString();
  return renderToStaticMarkup(
    createElement(OrderTracker, {
      token: "t",
      pushKey: null,
      renderedAt: now,
      initial: { status: "NEW", etaMinutes: null, tz: "America/Sao_Paulo", acceptedAt: null, readyAt: null, completedAt: null, cancelledAt: null, cancelledBy: null, cancelReason: null, updatedAt: createdAt, ...snap },
      order: {
        id: "p1", number: "#0007", createdAt, mode, items: [], subtotal: 1000, discount: 0, deliveryCharged: null, total: 1000, couponCode: null, customerName: "Ana", address: "", reference: "", payment: "PIX", changeFor: null,
        ...more,
        store: { href: "/loja/loja", name: "Loja", logoUrl: null, brandColor: "#123456", whatsapp: "18990000000", phone: null, address: "", openingHours: hours, ...store },
      },
    }),
  );
}

describe("esperando a loja aceitar", () => {
  it("aberta: confirma em instantes; depois de 5 minutos, o aviso", () => {
    expect(screen("2026-12-17T20:03:00-03:00", 3)).toContain(SOON);
    const late = screen("2026-12-17T20:06:00-03:00", 6);
    expect(late).toContain(ALARM);
    expect(late).toContain("Chamar a loja");
  });

  it("fechada: diz que confirma quando abrir, sem alarme, a noite toda", () => {
    for (const html of [screen("2026-12-17T22:01:00-03:00", 1), screen("2026-12-17T22:10:00-03:00", 13), screen("2026-12-18T03:00:00-03:00", 300)]) {
      expect(html).toContain(CLOSED);
      expect(html).not.toContain(SOON);
      expect(html).not.toContain(ALARM);
      expect(html).not.toContain("Chamar a loja");
    }
    // abriu e continua parado: é quando a loja é lembrada
    expect(screen("2026-12-18T08:01:00-03:00", 600)).toContain(ALARM);
  });

  it("vale o relógio da cidade da loja: 22h30 em Brasília ainda é 21h30 em Três Lagoas", () => {
    expect(screen("2026-12-17T22:30:00-03:00", 10, { snap: { tz: "America/Campo_Grande" } })).toContain(ALARM);
    expect(screen("2026-12-17T23:30:00-03:00", 10, { snap: { tz: "America/Campo_Grande" } })).toContain(CLOSED);
  });

  it("agendado para logo depois de abrir: chega a hora de preparar com a loja ainda fechada, e não há alarme", () => {
    const early = screen("2026-12-18T07:50:00-03:00", 600, { snap: { scheduledSlot: "2026-12-18|08:30" } });
    expect(early).toContain("Seu pedido está agendado para hoje, às 08:30");
    expect(early).not.toContain(ALARM);
    expect(screen("2026-12-18T08:05:00-03:00", 600, { snap: { scheduledSlot: "2026-12-18|08:30" } })).toContain(ALARM);
  });

  it("loja sem horário cadastrado: como sempre, avisa depois de 5 minutos", () => {
    expect(screen("2026-12-17T23:00:00-03:00", 3, { hours: "{}" })).toContain(SOON);
    expect(screen("2026-12-17T23:00:00-03:00", 6, { hours: "{}" })).toContain(ALARM);
  });
});

describe("loja sem WhatsApp ou fora do ar", () => {
  const late = "2026-12-17T20:06:00-03:00";
  it("sem WhatsApp, o aviso não manda chamar por lá", () => {
    expect(screen(late, 6)).toContain("Se preferir, chame no WhatsApp.");
    const html = screen(late, 6, { store: { whatsapp: null } });
    expect(html).toContain(ALARM);
    expect(html).not.toContain("WhatsApp");
  });
  it("página da loja fora do ar: o logo não leva a um endereço que não abre", () => {
    expect(screen(late, 1)).toContain('href="/loja/loja"');
    expect(screen(late, 1, { store: { href: null } })).not.toContain("/loja/");
  });
});

describe("não compareceu", () => {
  const more = { service: true, preferredSlot: "2026-12-17|15:00", slotMinutes: 60 };
  const at = "2026-12-17T20:03:00-03:00";
  const off = { status: "CANCELLED", cancelledBy: "STORE", cancelledAt: "2026-12-17T21:00:00.000Z" };
  const missed = { ...off, cancelReason: "Não compareceu" };
  const pix = { state: "CANCELLED" as const, payload: null, amount: 1000, storeName: "Loja" };
  it("aparece como falta, sem dizer que a loja cancelou e sem devolver um Pix que não existiu", () => {
    const html = screen(at, 600, { more, snap: { ...missed, pix } });
    expect(html).toContain("Você não compareceu");
    expect(html).not.toMatch(/cancelou|cancelado|devolve/i);
  });
  it("pagou de verdade: a devolução continua à vista", () => {
    expect(screen(at, 600, { more, snap: { ...missed, pix: { ...pix, paid: true } } })).toContain("a loja devolve o valor");
  });
  it("cancelamento comum: como sempre", () => {
    const html = screen(at, 600, { more, snap: { ...off, cancelReason: "Pedido duplicado", pix } });
    expect(html).toContain("A loja cancelou: Pedido duplicado");
    expect(html).toContain("a loja devolve o valor");
    // o próprio cliente cancelou: nunca é falta
    expect(screen(at, 600, { more, snap: { ...missed, cancelledBy: "CUSTOMER" } })).toContain("Você cancelou este pedido.");
  });
});

describe("atendimento marcado", () => {
  it("o cartão mostra o dia marcado, não uma previsão em minutos", () => {
    const more = { service: true, preferredSlot: "2026-12-21|09:00", slotMinutes: 60 };
    const html = screen("2026-12-17T20:03:00-03:00", 3, { more, snap: { status: "ACCEPTED", acceptedAt: "2026-12-17T23:01:00.000Z", etaMinutes: 30 } });
    expect(html).toContain('Segunda, 21/12<span class="block tabular-nums">09:00 às 10:00');
    expect(html).not.toContain("Previsão");
  });

  it("a tela aberta de um dia para o outro: amanhã vira hoje, no relógio da loja", () => {
    const more = { service: true, preferredSlot: "2026-12-18|19:00", slotMinutes: 60, professionalName: "Bia" };
    const accepted = { status: "ACCEPTED", acceptedAt: "2026-12-17T23:01:00.000Z" };
    const eve = screen("2026-12-17T23:30:00-03:00", 60, { more, snap: accepted });
    expect(eve).toContain(">Amanhã<");
    expect(eve).toMatch(/Com <b[^>]*>Bia</);
    const day = screen("2026-12-18T07:30:00-03:00", 540, { more, snap: accepted });
    expect(day).toContain(">Hoje<");
    expect(day).not.toMatch(/amanhã/i);
    // em Três Lagoas ainda falta uma hora para a meia-noite
    expect(screen("2026-12-18T00:30:00-03:00", 60, { more, snap: { ...accepted, tz: "America/Campo_Grande" } })).toContain(">Amanhã<");
  });

  const booked = { service: true, preferredSlot: "2026-12-18|19:00", slotMinutes: 60 };
  const change = { until: "2026-12-18T10:00:00.000Z", movesLeft: 3, hours: 12 };
  const born = { status: "ACCEPTED", acceptedAt: "2026-12-17T23:00:00.000Z", change };
  const times = (html: string, text: string) => html.split(text).length - 1;

  it("nasceu confirmado: diz isso, e remarca ou cancela até o prazo", () => {
    const html = screen("2026-12-17T20:03:00-03:00", 3, { more: booked, snap: born });
    expect(html).toContain("Confirmado");
    expect(html).toContain("Horário confirmado");
    expect(html).toContain("Dá para mudar até amanhã, às 07:00.");
    expect(html).toContain("Remarcar");
    expect(html).toContain("Cancelar horário");
    expect(html).not.toContain("Cancelar pedido");
    expect(html).not.toMatch(/aceit|preparando/);
  });
  it("prazo vencido: os botões saem e o WhatsApp entra no lugar, uma vez só", () => {
    const html = screen("2026-12-18T07:01:00-03:00", 660, { more: booked, snap: born });
    expect(html).toContain("O prazo para mudar por aqui terminou");
    expect(html).not.toContain("Remarcar</button>");
    expect(html).not.toContain("Cancelar horário");
    expect(times(html, "Falar com a loja")).toBe(1);
    const mute = screen("2026-12-18T07:01:00-03:00", 660, { more: booked, snap: born, store: { whatsapp: null } });
    expect(mute).toContain("fale com a loja");
    expect(mute).not.toContain("wa.me");
  });
  it("esperando a loja: um cancelar só; depois de remarcar, a espera conta do novo horário", () => {
    const html = screen("2026-12-17T20:03:00-03:00", 3, { more: booked, snap: { change } });
    expect(html).toContain("Esperando a loja confirmar");
    expect(html).toContain("Cancelar horário");
    expect(html).not.toContain("Cancelar pedido");
    const moved = { change: { ...change, movesLeft: 2 }, updatedAt: "2026-12-17T23:01:00.000Z" };
    const fresh = screen("2026-12-17T20:03:00-03:00", 3000, { more: booked, snap: moved });
    expect(fresh).toContain("A loja recebeu o seu novo horário");
    expect(fresh).not.toContain(ALARM);
    expect(screen("2026-12-17T20:08:00-03:00", 3000, { more: booked, snap: moved })).toContain("A loja ainda não viu seu novo horário");
  });
  it("cancelado ou concluído: sem cartão, o horário fica no resumo", () => {
    const html = screen("2026-12-17T20:03:00-03:00", 3, { more: booked, snap: { status: "CANCELLED", cancelledBy: "CUSTOMER" } });
    expect(html).not.toContain("Seu horário");
    expect(html).toContain("Marcado para");
  });
  it("sem hora marcada, nada muda: o cancelar de sempre", () => {
    const html = screen("2026-12-17T20:03:00-03:00", 3, { more: { service: true, preferredSlot: "2026-12-18|AFTERNOON" } });
    expect(html).toContain("Cancelar pedido");
    expect(html).toContain("Aguardando a loja");
    expect(html).not.toContain("Seu horário");
  });

  it("agendado: a linha do tempo e o resumo dizem o mesmo dia", () => {
    const html = screen("2026-12-18T07:30:00-03:00", 540, { more: { preferredSlot: "2026-12-18|23:30" }, snap: { status: "ACCEPTED", acceptedAt: "2026-12-17T23:01:00.000Z", scheduledSlot: "2026-12-18|23:30" } });
    expect(html).toContain("Para hoje, às 23:30");
    expect(html).toContain("Agendado para");
    expect(html).not.toContain("amanhã");
  });

  it("o relógio anda enquanto houver algo na tela que mude com a hora", () => {
    expect(clockRuns({ status: "NEW", preferredSlot: null })).toBe(true);
    expect(clockRuns({ status: "ACCEPTED", preferredSlot: null })).toBe(false);
    expect(clockRuns({ status: "ACCEPTED", preferredSlot: "2026-12-18|19:00" })).toBe(true);
    expect(clockRuns({ status: "READY", preferredSlot: "2026-12-18|AFTERNOON" })).toBe(true);
  });
});

describe("resumo do pedido sob orçamento", () => {
  const item = (priceType: string, unitPrice: number) => ({ productId: priceType, name: priceType, qty: 1, unitPrice, note: "", options: [], priceType });
  const now = "2026-12-17T20:03:00-03:00";
  it("só orçamento: sem 'Subtotal R$ 0,00' em cima do total a combinar", () => {
    const html = screen(now, 1, { more: { items: [item("QUOTE", 0)], subtotal: 0, total: 0, payment: null } });
    expect(html).toContain("A combinar");
    expect(html).not.toContain("Subtotal");
  });
  it("misturado com item de preço fechado: o subtotal continua", () => {
    expect(screen(now, 1, { more: { items: [item("QUOTE", 0), item("FIXED", 5000)], subtotal: 5000, total: 5000 } })).toContain("Subtotal");
  });
});

describe("pedido por peso", () => {
  const now = "2026-12-17T20:03:00-03:00";
  const bolo = (done: boolean): NonNullable<Props["order"]["items"]>[number] => {
    const measure = { unit: "kg" as const, asked: 2000, amount: done ? 2150 : 2000, rate: 6000, weigh: true, ...(done ? { done: true } : {}) };
    const flavor = { id: "s2", group: "Sabor", name: "Leitinho com morango", price: 1500, per: true };
    return { productId: "p", name: "Bolo de festa", qty: 1, unitPrice: done ? 16125 : 15000, note: "", options: [measureOption(measure), flavor], measure, ...(done ? {} : { priceType: "ABOUT" }) };
  };
  const show = (done: boolean, status = "ACCEPTED") =>
    screen(now, 1, { more: { items: [bolo(done)], subtotal: done ? 16125 : 15000, total: done ? 16125 : 15000 }, snap: { status } }).replace(/\u00a0/g, " ");

  it("antes de pesar: '2 kg', o valor com ≈ e por que ele ainda muda", () => {
    const html = show(false);
    expect(html).toContain(">2 kg<");
    expect(html).toContain(">Leitinho com morango<");
    expect(html.match(/≈ R\$ 150,00/g)).toHaveLength(2);
    expect(html).toContain("A loja pesa quando ficar pronto");
    expect(show(false, "CANCELLED")).not.toContain("A loja pesa");
  });
  it("depois: o total certo, quanto foi pedido e quanto pesou", () => {
    const html = show(true, "READY");
    expect(html).toContain("Pediu 2 kg, pesou 2,15 kg");
    expect(html).toContain("R$ 161,25");
    expect(html).not.toContain("≈");
    expect(html).not.toContain("Valor aproximado");
  });
  it("Pix pelo app espera o valor certo", () => {
    const pix = { state: "WAITING" as const, payload: null, amount: null, storeName: "Loja" };
    expect(screen(now, 1, { snap: { status: "ACCEPTED", pix: { ...pix, weighing: true } } })).toContain("quando o pedido ficar pronto e a loja fechar o valor certo");
    expect(screen(now, 1, { snap: { pix } })).toContain("quando a loja aceitar o pedido");
  });
});

describe("depois de pesar e na encomenda", () => {
  const now = "2026-12-17T20:03:00-03:00";
  const nb = (html: string) => html.replace(/\u00a0/g, " ");
  it("o troco pedido que não cobre mais o total fica a combinar", () => {
    const cash = (total: number, changeFor: number | null) => nb(screen(now, 1, { more: { payment: "CASH", total, subtotal: total, changeFor } }));
    expect(cash(21850, 21000)).toContain("· troco a combinar (pediu para R$ 210,00)");
    expect(cash(20500, 21000)).toContain("· troco para R$ 210,00");
    expect(cash(20500, null)).toContain("· sem troco");
  });
  it("encomenda serve para quem faz o próprio bolo", () => {
    const html = screen(now, 60, { snap: { status: "READY", leadTimeDays: 2, acceptedAt: "2026-12-17T22:30:00.000Z", readyAt: "2026-12-17T23:00:00.000Z" } });
    expect(html).toContain("A loja confirmou e está preparando");
    expect(html).toContain("Pronto para retirar");
    expect(html).not.toMatch(/Chegou|providenci/);
  });
  it("nenhum parágrafo solto dentro da lista de valores", () => {
    const item = { productId: "q", name: "q", qty: 1, unitPrice: 0, note: "", options: [], priceType: "QUOTE" };
    const html = screen(now, 1, { more: { items: [item], subtotal: 0, total: 0 } });
    expect(html).toContain("A combinar");
    for (const [dl] of html.matchAll(/<dl.*?<\/dl>/g)) expect(dl).not.toContain("<p");
  });
});

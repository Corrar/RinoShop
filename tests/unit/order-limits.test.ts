/** Limites do envio de pedido: quem divide a internet (família, Wi-Fi da loja, operadora) não trava um ao outro. */
import { describe, expect, it } from "vitest";
import { orderLimits, orderLimitText, type OrderSender } from "@/lib/order-limits";

/** contadores como os do banco, só para uma hora */
function hour() {
  const count = new Map<string, number>();
  return (s: OrderSender) => {
    const full = orderLimits(s).find((l) => (count.get(l.key) ?? 0) >= l.limit);
    if (!full) for (const l of orderLimits(s)) count.set(l.key, (count.get(l.key) ?? 0) + 1);
    return full?.reason ?? null;
  };
}
const guest = (over: Partial<OrderSender> = {}): OrderSender => ({ userId: null, ip: "200.1.1.1", phone: "18990001000", storeId: "lanche", ...over });
const phone = (i: number) => `1899${String(i).padStart(7, "0")}`;

describe("orderLimits", () => {
  it("sem conta, o limite apertado é por WhatsApp: outra pessoa no mesmo Wi-Fi continua pedindo", () => {
    const send = hour();
    const mine = Array.from({ length: 13 }, () => send(guest()));
    expect(mine.slice(0, 12).every((r) => r === null)).toBe(true);
    expect(mine[12]).toBe("person");
    expect(send(guest({ phone: "18990002000" }))).toBeNull();
  });

  it("uma cidade atrás do mesmo endereço da operadora: 200 pedidos numa hora, em 10 lojas, passam todos", () => {
    const send = hour();
    const refused = Array.from({ length: 200 }, (_, i) => send(guest({ phone: phone(i), storeId: `loja${i % 10}` }))).filter(Boolean);
    expect(refused).toEqual([]);
  });

  it("trocar de WhatsApp a cada pedido falso não enche uma loja nem todas elas", () => {
    const one = hour();
    expect(Array.from({ length: 500 }, (_, i) => one(guest({ phone: phone(i) }))).filter((r) => r === null)).toHaveLength(60);
    const all = hour();
    expect(Array.from({ length: 900 }, (_, i) => all(guest({ phone: phone(i), storeId: `loja${i % 20}` }))).filter((r) => r === null)).toHaveLength(240);
  });

  it("ninguém trava o WhatsApp de outra pessoa mandando pedidos com o número dela de outra internet", () => {
    const send = hour();
    for (let i = 0; i < 20; i++) send(guest({ ip: "6.6.6.6" }));
    expect(send(guest())).toBeNull();
  });

  it("com conta, conta só a pessoa: a internet cheia não a atinge", () => {
    const send = hour();
    for (let i = 0; i < 100; i++) send(guest({ phone: phone(i) }));
    const ana = guest({ userId: "ana" });
    expect(Array.from({ length: 31 }, () => send(ana)).map(String)).toEqual([...Array(30).fill("null"), "person"]);
  });

  it("o texto diz a saída que funciona em cada caso", () => {
    expect(orderLimitText("person", 2400)).toBe("Muitos pedidos seguidos. Tente de novo em 40 minutos.");
    expect(orderLimitText("network", 2400)).toBe("Muitos pedidos sem conta saíram desta mesma internet. Entre na sua conta para enviar agora, ou tente de novo em 40 minutos.");
  });
});

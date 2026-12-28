import { describe, expect, it } from "vitest";
import { mailsStatus, nextStatus, pickReach } from "@/lib/order-reach";

describe("por onde o cliente é avisado", () => {
  it("aparelho, depois WhatsApp, depois e-mail; sem nenhum, a loja avisa", () => {
    expect(pickReach({ device: true, whatsapp: true, email: true })).toBe("device");
    expect(pickReach({ device: false, whatsapp: true, email: true })).toBe("whatsapp");
    expect(pickReach({ device: false, whatsapp: false, email: true })).toBe("email");
    expect(pickReach({ device: false, whatsapp: false, email: false })).toBeNull();
  });

  const o = { leadTimeDays: null, preferredSlot: null, cancelledBy: null };
  it("e-mail no Pronto e no cancelado pela loja; no aceite, só encomenda e agendado", () => {
    expect(mailsStatus({ ...o, status: "READY" })).toBe(true);
    expect(mailsStatus({ ...o, status: "CANCELLED", cancelledBy: "STORE" })).toBe(true);
    expect(mailsStatus({ ...o, status: "CANCELLED", cancelledBy: "CUSTOMER" })).toBe(false);
    expect(mailsStatus({ ...o, status: "ACCEPTED" })).toBe(false);
    expect(mailsStatus({ ...o, status: "ACCEPTED", leadTimeDays: 3 })).toBe(true);
    expect(mailsStatus({ ...o, status: "ACCEPTED", preferredSlot: "2026-12-30|18:30" })).toBe(true);
    // período é preferência, não é combinado
    expect(mailsStatus({ ...o, status: "ACCEPTED", preferredSlot: "2026-12-30|MORNING" })).toBe(false);
    for (const status of ["NEW", "COMPLETED"]) expect(mailsStatus({ ...o, status, leadTimeDays: 3 })).toBe(false);
  });

  it("no pedido aberto, o aviso que não pode faltar é o Pronto", () => {
    expect(["NEW", "ACCEPTED", "READY", "COMPLETED", "CANCELLED"].map(nextStatus)).toEqual(["READY", "READY", "READY", null, null]);
  });
});

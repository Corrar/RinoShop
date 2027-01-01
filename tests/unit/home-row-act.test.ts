/** Uma ação por linha no Início, e o Desfazer que segura o envio. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushLater, heldKeys, later, undoLater } from "@/lib/home/later";
import { needsCheck, rowTap, slotBegan, stepsTo } from "@/lib/home/row-act";

const o = (more: object = {}) => ({ status: "ACCEPTED", mode: null, check: false, courier: false, ...more });

describe("o toque único da linha", () => {
  it("serviço: Aceitar no novo, Atendi depois que a hora começa, nada antes", () => {
    expect(rowTap(o({ status: "NEW" }), "Atendi", false)).toEqual({ to: "ACCEPTED", label: "Aceitar" });
    expect(rowTap(o(), "Atendi", false)).toBeNull();
    expect(rowTap(o(), "Atendi", true)).toEqual({ to: "COMPLETED", label: "Atendi" });
    expect(rowTap(o({ status: "READY" }), "Concluir", true)).toEqual({ to: "COMPLETED", label: "Concluir" });
  });
  it("encomenda: Pronta (ou Saiu) primeiro, Entreguei depois", () => {
    expect(rowTap(o({ mode: "PICKUP" }), "Entreguei", true)).toEqual({ to: "READY", label: "Pronta" });
    expect(rowTap(o({ mode: "DELIVERY" }), "Entreguei", true)).toEqual({ to: "READY", label: "Saiu" });
    expect(rowTap(o({ status: "READY", mode: "PICKUP" }), "Entreguei", false)).toEqual({ to: "COMPLETED", label: "Entreguei" });
  });
  it("o que pede conferência não tem atalho, e com entregador quem conclui é ele", () => {
    for (const status of ["NEW", "ACCEPTED", "READY"]) expect(rowTap(o({ status, check: true }), "Atendi", true)).toBeNull();
    expect(rowTap(o({ status: "READY", courier: true }), "Entreguei", true)).toBeNull();
    expect(rowTap(o({ status: "COMPLETED" }), "Atendi", true)).toBeNull();
  });
  it("Pix avisado e peso pedem conferência; Pix já confirmado não", () => {
    const at = new Date();
    expect(needsCheck({ pixClaimedAt: at, paidAt: null, items: [] })).toBe(true);
    expect(needsCheck({ pixClaimedAt: at, paidAt: at, items: [] })).toBe(false);
    expect(needsCheck({ pixClaimedAt: null, paidAt: null, items: [{ measure: { weigh: true } as never }] })).toBe(true);
  });
  it("os passos até lá: do aceito ao concluído passa por pronto", () => {
    expect(stepsTo("ACCEPTED", "COMPLETED")).toEqual(["ACCEPTED", "READY"]);
    expect(stepsTo("NEW", "ACCEPTED")).toEqual(["NEW"]);
    expect(stepsTo("READY", "ACCEPTED")).toBeNull();
    expect(stepsTo("NEW", "COMPLETED")).toBeNull();
  });
  it("já começou: pela hora, pelo período, e sem dia combinado sempre", () => {
    const began = (slot: string | null, at: number) => slotBegan(slot, "2027-03-12", at);
    expect(began("2027-03-12|09:00", 540)).toBe(true);
    expect(began("2027-03-12|09:00", 539)).toBe(false);
    expect(began("2027-03-12|AFTERNOON", 719)).toBe(false);
    expect(began("2027-03-12|AFTERNOON", 720)).toBe(true);
    expect(began("2027-03-11|EVENING", 0)).toBe(true);
    expect(began("2027-03-13|MORNING", 1000)).toBe(false);
    expect(began(null, 0)).toBe(true);
  });
});

describe("Desfazer segura o envio", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const run = (ok = true) => vi.fn(async () => ok);
  it("só grava depois do tempo do aviso; desfeito antes, nada vai", async () => {
    const [a, b] = [run(), run()];
    later("a", a, 8000);
    expect(heldKeys().has("a")).toBe(true);
    expect(undoLater("a")).toBe(true);
    await vi.advanceTimersByTimeAsync(9000);
    expect(a).not.toHaveBeenCalled();
    expect(heldKeys().has("a")).toBe(false);
    later("b", b, 8000);
    await vi.advanceTimersByTimeAsync(8000);
    expect(b).toHaveBeenCalledTimes(1);
    // já foi: não tem volta, e a linha segue resolvida até a tela se atualizar
    expect(undoLater("b")).toBe(false);
    expect(heldKeys().has("b")).toBe(true);
  });
  it("o próximo toque manda o anterior na hora, e sair da tela manda o que falta", async () => {
    const [a, b] = [run(), run()];
    later("c", a, 8000);
    later("d", b, 8000);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).not.toHaveBeenCalled();
    flushLater();
    expect(b).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(9000);
    expect(b).toHaveBeenCalledTimes(1);
  });
  it("depois de enviada, a marca sai sozinha: o pedido que volta para a loja não fica travado", async () => {
    later("volta", run(), 10);
    await vi.advanceTimersByTimeAsync(10);
    expect(heldKeys().has("volta")).toBe(true);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(heldKeys().has("volta")).toBe(false);
  });
  it("se não deu certo, a linha volta", async () => {
    later("e", run(false), 10);
    await vi.advanceTimersByTimeAsync(10);
    expect(heldKeys().has("e")).toBe(false);
  });
});

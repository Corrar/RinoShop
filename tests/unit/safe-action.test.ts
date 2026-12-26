import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// o aviso flutuante só existe no navegador: aqui guardamos o que seria mostrado
const shown: { message: string; tone: string }[] = [];
vi.mock("@/components/ui/toast", () => {
  const toast = (message: string, tone = "info") => void shown.push({ message, tone });
  toast.error = (m: string) => toast(m, "error");
  toast.success = (m: string) => toast(m, "success");
  return { toast };
});

const { UnrecognizedActionError } = await import("next/dist/client/components/unrecognized-action-error");
const { failureMessage, isNewVersionError, reloadIfNewVersion, runAction, safeAction } = await import("@/lib/safe-action");

let reload: ReturnType<typeof vi.fn>;
let replaceState: ReturnType<typeof vi.fn>;
beforeEach(() => {
  shown.length = 0;
  reload = vi.fn();
  replaceState = vi.fn();
  vi.useFakeTimers();
  vi.stubGlobal("window", {
    location: { reload, href: "https://vitraa.test/loja/x?produto=p1#precos" },
    history: { state: { __NA: true, vitraaSheet: 1 }, replaceState },
    setTimeout: globalThis.setTimeout,
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("isNewVersionError", () => {
  it("reconhece a ação que não existe mais depois de um deploy", () => {
    expect(isNewVersionError(new UnrecognizedActionError("Server Action \"7f00\" was not found"))).toBe(true);
  });

  it("não confunde com outros erros", () => {
    expect(isNewVersionError(new Error("timeout"))).toBe(false);
    expect(isNewVersionError(null)).toBe(false);
  });
});

describe("runAction", () => {
  it("versão nova no ar: avisa e recarrega a página em vez de travar", async () => {
    const r = await runAction(() => Promise.reject(new UnrecognizedActionError("not found")));
    expect(r).toBeNull();
    expect(shown.at(-1)?.message).toMatch(/atualizado/i);
    vi.runAllTimers();
    expect(reload).toHaveBeenCalledOnce();
  });

  it("falha comum: mostra o erro e não recarrega", async () => {
    const r = await runAction(() => Promise.reject(new Error("500")));
    expect(r).toBeNull();
    expect(shown.at(-1)?.tone).toBe("error");
    vi.runAllTimers();
    expect(reload).not.toHaveBeenCalled();
  });

  it("resultado { ok: false } vira aviso de erro e volta normalmente", async () => {
    const r = await runAction(async () => ({ ok: false, message: "Pedido já foi aceito." }));
    expect(r).toEqual({ ok: false, message: "Pedido já foi aceito." });
    expect(shown.at(-1)).toEqual({ message: "Pedido já foi aceito.", tone: "error" });
  });
});

// a sacola e os botões de aviso têm o próprio texto de falha ("Sem conexão…"): com versão nova ele não vale
describe("reloadIfNewVersion", () => {
  it("versão nova: avisa, recarrega e deixa no endereço o que abre a janela de novo", () => {
    expect(reloadIfNewVersion(new UnrecognizedActionError("not found"), "sacola")).toBe(true);
    expect(shown).toEqual([{ message: "O Vitraa foi atualizado. Recarregando a página…", tone: "info" }]);
    // o estado do histórico (do Next e da janela aberta) fica como está
    expect(replaceState).toHaveBeenCalledExactlyOnceWith({ __NA: true, vitraaSheet: 1 }, "", "/loja/x?produto=p1&sacola=1#precos");
    expect(reload).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(reload).toHaveBeenCalledOnce();
  });

  it("a janela de um produto volta pelo link dele", () => {
    reloadIfNewVersion(new UnrecognizedActionError("not found"), "produto", "p 2");
    expect(replaceState.mock.calls[0][2]).toBe("/loja/x?produto=p+2#precos");
  });

  it("sem janela para reabrir, o endereço não muda", () => {
    expect(reloadIfNewVersion(new UnrecognizedActionError("not found"))).toBe(true);
    expect(replaceState).not.toHaveBeenCalled();
  });

  it("outra falha: quem chamou mostra o próprio texto", () => {
    expect(reloadIfNewVersion(new TypeError("Failed to fetch"), "sacola")).toBe(false);
    vi.runAllTimers();
    expect([shown.length, replaceState.mock.calls.length, reload.mock.calls.length]).toEqual([0, 0, 0]);
  });
});

describe("safeAction (formulários)", () => {
  it("versão nova: pede para recarregar sem perder o que foi digitado", async () => {
    type State = { ok: boolean; message?: string };
    const act = safeAction<State, undefined>(async () => {
      throw new UnrecognizedActionError("not found");
    });
    const r = await act({ ok: true }, undefined);
    expect(r?.ok).toBe(false);
    expect(r?.message).toMatch(/recarregue/i);
    expect(reload).not.toHaveBeenCalled();
  });

  it("failureMessage explica a versão nova", () => {
    expect(failureMessage(new UnrecognizedActionError("x"))).toMatch(/atualizado/i);
  });
});

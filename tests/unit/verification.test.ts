/** A conferência do motoboy na tela: só o que o servidor informou, uma resposta por vez, e a consulta que não gasta à toa. */
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Verification } from "@/components/motoboy/verification";
import { approvalMark, checkState, freshApproval, pollWait, watchCheck, type CheckCard } from "@/components/motoboy/verification-rules";
import { stepAsked } from "@/components/motoboy/signup-steps";
import type { CheckProgress, CheckStage } from "@/lib/courier/check-view";
import { ANSWER_BY, bannedIn } from "@/lib/courier/rules";

vi.mock("@/app/(site)/motoboys/actions", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const NOW = "2026-12-27T15:00:00.000Z";
const card = (more: Partial<CheckCard> = {}): CheckCard => ({ id: "p1", key: "PENDING", answered: false, check: null, asks: [], items: [], checkedAt: null, pixSet: true, canAskPerson: false, selfieCode: null, ...more });
const reading = (stage: "SENT" | "READING" | "AGAIN" | "PERSON") => card({ check: { stage, since: NOW, files: ["CNH", "SELFIE", "PHOTO"] } });
const html = (c: CheckCard, on = true) => renderToStaticMarkup(h(Verification, { card: c, at: "app", on, now: NOW }));
const text = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const cnh = [{ text: "A CNH está cortada.", files: ["CNH" as const], field: null }];

describe("o que a tela mostra", () => {
  it("segue o servidor", () => {
    for (const s of ["SENT", "READING", "AGAIN", "PERSON"] as const) expect(checkState(reading(s))).toBe(s);
    // sem o detalhe, em conferência é com uma pessoa
    expect(checkState(card())).toBe("PERSON");
    expect(checkState(card({ key: "FIX", asks: cnh }))).toBe("FIX");
    expect(checkState(card({ key: "FIX", answered: true }))).toBe("SEND");
    for (const key of ["DRAFT", "REJECTED", "PAUSED", "REMOVED", "CNH_EXPIRED", "APPROVED"]) expect(checkState(card({ key })), key).toBeNull();
    // aprovado que mandou documento novo, e a mudança que não passou
    expect(checkState({ ...reading("READING"), key: "APPROVED" })).toBe("READING");
    expect(checkState(card({ key: "APPROVED", asks: cnh }))).toBe("FIX");
    // pausado ou fora da rede, a situação é outra
    expect(checkState(card({ key: "PAUSED", asks: cnh }))).toBeNull();
  });
  it("etapas de verdade: só a primeira vem feita enquanto lê, sem porcentagem", () => {
    const t = html(reading("READING"));
    expect(t.match(/, feito/g)).toHaveLength(1);
    expect(t.match(/aria-current="step"/g)).toHaveLength(1);
    expect(text(t)).toContain("CNH, selfie e foto do perfil");
    expect(text(t)).not.toMatch(/%|aprovad/i);
  });
  it("com uma pessoa: o prazo de sempre, sem dizer o motivo", () => {
    const t = text(html(reading("PERSON")));
    expect(t).toContain("Uma pessoa do Vitraa vai conferir");
    expect(t).toContain(ANSWER_BY);
    expect(t).not.toMatch(/suspeit|repetid|montad|motivo/i);
  });
  it("correção: um bloco por pedido, com o arquivo certo ou o passo certo", () => {
    const t = html(card({ key: "FIX", canAskPerson: true, selfieCode: "4821", asks: [...cnh, { text: "O papel não aparece.", files: ["SELFIE"], field: null }, { text: "O nome está diferente.", files: [], field: "name" }] }));
    expect(t.match(/data-ask/g)).toHaveLength(3);
    expect(t).toContain('data-kind="CNH"');
    expect(t).toContain('data-kind="SELFIE"');
    expect(t).toContain("4821");
    expect(t).toContain('href="/motoboy/cadastro?passo=name"');
    expect(t).toContain("Quero que uma pessoa confira");
  });
  it("a placa não bate: outro documento ali mesmo, ou mudar o que digitou", () => {
    const t = html(card({ key: "FIX", asks: [{ text: "A placa do documento não é a do cadastro.", files: ["BIKE_DOC"], field: "bike" }] }));
    expect(t).toContain('data-kind="BIKE_DOC"');
    expect(t).toContain('href="/motoboy/cadastro?passo=bike"');
  });
  it("selfie sem código à mão: vai para a tela que mostra o código", () => {
    const t = html(card({ key: "FIX", asks: [{ text: "O papel não aparece.", files: ["SELFIE"], field: null }] }));
    expect(t).not.toContain('data-kind="SELFIE"');
    expect(t).toContain('href="/motoboy/cadastro?passo=files"');
  });
  it("rede desligada: não recebe documento, e a tela não oferece", () => {
    const t = html(card({ key: "FIX", asks: cnh }), false);
    expect(t).toContain("A CNH está cortada.");
    expect(t).not.toMatch(/data-kind|\/motoboy\/cadastro/);
  });
  it("tudo mandado, falta só enviar: um botão", () => {
    expect(html(card({ key: "FIX", answered: true }))).toContain("Enviar meu cadastro");
  });
  it("nenhum estado usa palavra proibida nem promete tempo de leitura", () => {
    for (const c of [reading("SENT"), reading("READING"), reading("AGAIN"), reading("PERSON"), card({ key: "FIX", answered: true })]) {
      expect(bannedIn(text(html(c)))).toEqual([]);
      expect(text(html(c))).not.toMatch(/minuto|segundo/i);
    }
  });
});

describe("o botão da correção leva ao passo certo", () => {
  it("só passo que existe, e só na correção", () => {
    expect(stepAsked("name", "FIX")).toBe(3);
    expect(stepAsked("files", "FIX")).toBe(8);
    for (const bad of ["xx", "review", "duty", undefined, ["name"]]) expect(stepAsked(bad, "FIX")).toBeNull();
    expect(stepAsked("files", "DRAFT")).toBeNull();
  });
});

describe("aprovado aparece uma vez", () => {
  const c = card({ key: "APPROVED", checkedAt: "2026-12-26T15:00:00.000Z" });
  it("só a aprovação recente que este aparelho ainda não mostrou", () => {
    expect(freshApproval(c, NOW, null)).toBe("first");
    expect(freshApproval(c, NOW, approvalMark(c))).toBeNull();
    // já viu uma antes: agora foi a mudança
    expect(freshApproval(c, NOW, "p1 2026-01-01T00:00:00.000Z")).toBe("again");
    // outra conta no mesmo aparelho
    expect(freshApproval(c, NOW, "p2 2026-12-26T15:00:00.000Z")).toBe("first");
    expect(freshApproval({ ...c, checkedAt: "2026-12-01T15:00:00.000Z" }, NOW, null)).toBeNull();
    expect(freshApproval({ ...c, checkedAt: null }, NOW, null)).toBeNull();
    expect(freshApproval({ ...c, key: "PAUSED" }, NOW, null)).toBeNull();
    expect(freshApproval({ ...c, check: reading("READING").check }, NOW, null)).toBeNull();
    expect(freshApproval({ ...c, asks: cnh }, NOW, null)).toBeNull();
  });
});

describe("a consulta", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const page = () => {
    let fn = () => {};
    return { visibilityState: "visible" as DocumentVisibilityState, addEventListener: (_: string, f: () => void) => void (fn = f), removeEventListener: () => void (fn = () => {}), wake: () => fn() };
  };
  const shown = { stage: "READING" as CheckStage | null, situation: "PENDING" };
  it("4 segundos por 3 minutos; depois, 20", () => {
    expect([0, 179_999, 180_000].map(pollWait)).toEqual([4000, 4000, 20_000]);
  });
  it("avisa só quando algo mudou; escondida, não pergunta; parou, parou", async () => {
    const p = page();
    const read = vi.fn(async (): Promise<CheckProgress | null> => ({ stage: "READING", situation: "PENDING", due: false }));
    const changed = vi.fn();
    const stop = watchCheck({ shown, read, changed, page: p as never });
    await vi.advanceTimersByTimeAsync(8000);
    expect(read).toHaveBeenCalledTimes(2);
    expect(changed).not.toHaveBeenCalled();
    p.visibilityState = "hidden";
    await vi.advanceTimersByTimeAsync(20_000);
    expect(read).toHaveBeenCalledTimes(2);
    p.visibilityState = "visible";
    read.mockResolvedValue({ stage: null, situation: "APPROVED", due: false });
    p.wake();
    await vi.advanceTimersByTimeAsync(0);
    expect(changed).toHaveBeenCalledTimes(1);
    stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(read).toHaveBeenCalledTimes(3);
  });
  it("a leitura parou: abre a página de novo uma vez, e só insiste depois de 5 minutos", async () => {
    const changed = vi.fn();
    const stop = watchCheck({ shown, read: async () => ({ ...shown, due: true }), changed, page: page() as never });
    await vi.advanceTimersByTimeAsync(4 * 60_000);
    expect(changed).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    expect(changed).toHaveBeenCalledTimes(2);
    stop();
  });
  it("sem internet, tenta na próxima", async () => {
    const read = vi.fn(async () => null);
    const changed = vi.fn();
    const stop = watchCheck({ shown, read, changed, page: page() as never });
    await vi.advanceTimersByTimeAsync(8000);
    expect([read.mock.calls.length, changed.mock.calls.length]).toEqual([2, 0]);
    stop();
  });
});

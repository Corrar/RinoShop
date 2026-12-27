/** /motoboy/ganhos: a conta do período, o que falta receber (fora da conta) e as anotações. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { periodRange, type DueLine, type EarningsView } from "@/lib/courier/earnings-text";

vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh() {} }) }));
vi.mock("react-dom", async (load) => ({ ...(await load<typeof import("react-dom")>()), createPortal: (node: unknown) => node }));
vi.mock("@/app/motoboy/ganhos/actions", () => ({ saveEntryAction: null, removeEntryAction: null }));
const { EarningsScreen } = await import("@/components/motoboy-app/earnings/screen");
const { EntryWindow } = await import("@/components/motoboy-app/earnings/entry-window");
const { periodHref } = await import("@/components/motoboy-app/earnings/links");

beforeAll(() => void vi.stubGlobal("document", { body: {} }));
afterAll(() => vi.unstubAllGlobals());
const plain = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|").replace(/\u00a0/g, " ");

const view = (more: Partial<EarningsView> = {}): EarningsView => ({
  period: "semana", range: periodRange("semana", "2026-12-23"), today: "2026-12-23", firstDay: "2025-12-23", tz: "America/Sao_Paulo",
  receivedCents: 0, incomeCents: 0, expenseCents: 0, byKind: { FUEL: 0, MAINTENANCE: 0, OTHER: 0, INCOME: 0 }, profitCents: 0, dueCents: 0, lateCents: 0, due: [], toSettle: 0, deliveries: 0, lines: [], ...more,
});
const due = (more: Partial<DueLine> = {}): DueLine => ({ id: "d1", dealId: "c1", store: "Loja Azul", cents: 7200, inssCents: 0, workDay: "2026-12-20", cancelFee: false, dueDay: "2026-12-20", late: false, storeSaysPaid: false, complained: false, ...more });
const screen = (more: Partial<EarningsView> = {}, network = true) => renderToStaticMarkup(createElement(EarningsScreen, { view: view(more), network }));

describe("endereço do período", () => {
  it("o período de hoje fica sem data; os outros levam um dia deles", () => {
    expect(periodHref("semana", "2026-12-21", "2026-12-23")).toBe("/motoboy/ganhos?p=semana");
    expect(periodHref("semana", "2026-12-14", "2026-12-23")).toBe("/motoboy/ganhos?p=semana&d=2026-12-14");
    expect(periodHref("mes", "2026-11-01", "2026-12-23")).toBe("/motoboy/ganhos?p=mes&d=2026-11-01");
  });
});

describe("a conta", () => {
  it("mostra sobrou com as três parcelas, e o que falta receber separado", () => {
    const html = plain(screen({ receivedCents: 20000, incomeCents: 5000, expenseCents: 6050, profitCents: 18950, byKind: { FUEL: 4000, MAINTENANCE: 2050, OTHER: 0, INCOME: 5000 }, dueCents: 7200, lateCents: 7200, due: [due({ late: true })] }));
    expect(html).toMatch(/Sobrou\|R\$ 189,50/);
    expect(html).toMatch(/Recebido\|.*R\$ 200,00/);
    expect(html).toMatch(/Por fora\|.*R\$ 50,00/);
    expect(html).toMatch(/Gastos\|.*R\$ 60,50/);
    expect(html).toContain("Gasolina R$ 40,00, Manutenção R$ 20,50");
    expect(html).toMatch(/Ainda a receber\|.*R\$ 72,00/);
    expect(html).toContain("Atrasado");
    expect(html).toContain("não entra no que sobrou");
  });

  it("gastou mais do que entrou: valor negativo e explicado", () => {
    const html = plain(screen({ expenseCents: 3000, profitCents: -3000 }));
    expect(html).toMatch(/Sobrou\|− R\$ 30,00/);
    expect(html).toContain("Os gastos passaram do que entrou.");
  });

  it("a loja marcou que pagou: pede para confirmar e leva ao combinado", () => {
    const html = screen({ dueCents: 7200, due: [due({ storeSaysPaid: true })] });
    expect(html).toContain('href="/motoboy/trabalhos/combinado/c1"');
    expect(plain(html)).toContain("A loja marcou que pagou. Recebeu? Confirme no combinado.");
    expect(plain(html)).not.toContain("Atrasado");
  });
});

describe("a pessoa avisou que não recebeu", () => {
  it("continua atrasado mesmo com a loja dizendo que pagou, sem pedir de novo para confirmar", () => {
    const html = plain(screen({ dueCents: 7200, lateCents: 7200, due: [due({ late: true, complained: true, storeSaysPaid: true })] }));
    expect(html).toContain("Você avisou que ainda não recebeu. A loja marcou que pagou.");
    expect(html).not.toContain("Confirme no combinado");
  });
});

describe("a lista e o vazio", () => {
  it("agrupa por dia, com a loja, o dia do trabalho e a anotação", () => {
    const html = screen({
      lines: [
        { type: "RECEIVED", id: "r1", day: "2026-12-23", cents: 16000, inssCents: 0, store: "Loja Azul", dealId: "c9", workDay: "2026-12-22", cancelFee: false },
        { type: "ENTRY", id: "e1", day: "2026-12-22", cents: 4000, kind: "FUEL", note: "Posto da avenida" },
      ],
    });
    const text = plain(html);
    expect(text).toMatch(/Hoje, 23\/12.*Loja Azul.*Trabalho de 22\/12.*\+ R\$ 160,00.*Ontem, 22\/12.*Gasolina.*Posto da avenida.*− R\$ 40,00/);
    expect(html).toContain('href="/motoboy/trabalhos/combinado/c9"');
  });

  it("vazio: explica o que entra sozinho, o que anotar e quem vê", () => {
    expect(plain(screen())).toContain("Os ganhos combinados pela rede entram aqui quando você confirma que recebeu. O resto você anota.");
    expect(plain(screen({}, false))).toContain("O que a loja paga direto a você, você anota.");
    expect(plain(screen())).toContain("Só você vê suas anotações.");
  });

  it("não deixa ir para o futuro", () => {
    expect(screen()).not.toMatch(/<a [^>]*aria-label="Semana seguinte"/);
    expect(screen({ range: periodRange("semana", "2026-12-10") })).toMatch(/<a [^>]*aria-label="Semana seguinte"/);
  });
});

describe("janela de anotar", () => {
  const win = (kind: "FUEL" | "INCOME", entry?: object) =>
    renderToStaticMarkup(createElement(EntryWindow, { start: { kind, day: "2026-12-23", ...entry }, firstDay: "2025-12-23", today: "2026-12-23", onClose: () => {} } as never));

  it("gasto: tipo, valor com teclado de números, dia de hoje e observação opcional", () => {
    const html = win("FUEL");
    expect(plain(html)).toMatch(/Gasolina.*Manutenção.*Outros/);
    expect(html).toMatch(/inputMode="decimal"/i);
    expect(html).toMatch(/<input[^>]*type="date"[^>]*value="2026-12-23"/);
    expect(plain(html)).toContain("opcional");
    expect(plain(html)).not.toContain("Apagar");
  });

  it("ganho por fora não pergunta o tipo; o que já existe pode ser apagado", () => {
    expect(plain(win("INCOME"))).not.toContain("Gasolina");
    const html = win("INCOME", { id: "e1", cents: 1250, note: "Bico" });
    expect(html).toContain('value="12,50"');
    expect(plain(html)).toContain("Apagar");
  });
});

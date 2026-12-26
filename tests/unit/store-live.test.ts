import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { STORE_STATUS } from "@/lib/constants";
import { NO_HOURS_LABEL, openState } from "@/lib/hours";
import { panelStatus, publicStoreHref, storeSavedMessage, welcomeKind } from "@/lib/store-live";

const byStatus = <T>(fn: (status: string) => T) => Object.fromEntries(STORE_STATUS.map((s) => [s, fn(s)]));

describe("link para a página da loja no app", () => {
  it("só existe com a loja no ar: fora dela a página responde 404 até para o dono", () => {
    expect(byStatus((status) => publicStoreHref({ slug: "padaria", status }))).toEqual({
      PENDING: null,
      ACTIVE: "/loja/padaria",
      SUSPENDED: null,
      REJECTED: null,
    });
  });

  it("aceita o pedaço da página (ex.: a seção do Instagram)", () => {
    expect(publicStoreHref({ slug: "padaria", status: "ACTIVE" }, "#instagram")).toBe("/loja/padaria#instagram");
    expect(publicStoreHref({ slug: "padaria", status: "PENDING" }, "#instagram")).toBeNull();
  });

  it("nenhuma tela do painel escreve o endereço da loja na mão", () => {
    const files = ["src/app/painel", "src/components/painel"].flatMap((dir) =>
      readdirSync(dir, { recursive: true, encoding: "utf8" })
        .filter((f) => f.endsWith(".tsx"))
        .map((f) => join(dir, f)),
    );
    expect(files.length).toBeGreaterThan(50);
    const byHand = files.filter((f) => /href(=\{|: )`\/loja\/\$\{/.test(readFileSync(f, "utf8")));
    expect(byHand).toEqual([]);
  });
});

describe("boas-vindas depois do cadastro", () => {
  it("festa só para a loja no ar; em análise tem a versão dela; recusada ou suspensa não tem", () => {
    expect(byStatus(welcomeKind)).toEqual({ PENDING: "pending", ACTIVE: "live", SUSPENDED: null, REJECTED: null });
  });
});

describe("mensagem depois de salvar Minha loja", () => {
  it("só diz que já aparece no app quando a loja está no ar", () => {
    const msg = byStatus(storeSavedMessage);
    expect(msg.ACTIVE).toBe("Pronto! Sua loja foi atualizada e já aparece assim no app.");
    expect(msg.PENDING).toBe("Pronto! Salvamos. Sua loja ainda está em análise: conferimos de novo e avisamos quando entrar no ar.");
    expect(msg.REJECTED).toBe("Pronto! Salvamos. Sua loja está fora do ar: fale com o suporte do Vitraa para voltar.");
    expect(msg.SUSPENDED).toBe(msg.REJECTED);
  });
});

describe("situação da loja no topo do painel", () => {
  // terça, 14h em São Paulo
  const at = new Date("2026-06-09T17:00:00Z");
  const hours = (h: Record<string, [string, string][]>) => openState(JSON.stringify(h), at);

  it("sem horário cadastrado não é 'Fechada': os pedidos entram a qualquer hora", () => {
    for (const raw of ["{}", "", null]) {
      expect(panelStatus("ACTIVE", openState(raw, at))).toMatchObject({ tone: "bg-amber", label: NO_HOURS_LABEL, short: NO_HOURS_LABEL });
    }
  });

  it("aberta e fechada continuam como eram", () => {
    expect(panelStatus("ACTIVE", hours({ "2": [["08:00", "18:00"]] }))).toEqual({
      tone: "bg-mint",
      text: "text-mint",
      label: "Aberta agora · até 18:00",
      short: "Aberta · até 18:00",
    });
    const closed = panelStatus("ACTIVE", hours({ "2": [["18:00", "22:00"]] }));
    expect(closed).toMatchObject({ tone: "bg-fg-3", text: "text-fg-2" });
    expect(closed.label).toMatch(/^Fechada · abre /);
    expect(closed.short).toBe(closed.label);
  });

  it("fora do ar mostra a situação do cadastro, com ou sem horário", () => {
    expect(panelStatus("PENDING", openState("{}", at)).label).toBe("Em análise");
    expect(panelStatus("REJECTED", hours({ "2": [["08:00", "18:00"]] })).label).toBe("Recusada");
    expect(panelStatus("SUSPENDED", hours({ "2": [["08:00", "18:00"]] })).label).toBe("Suspensa");
  });
});

describe("textos do painel que toda loja lê", () => {
  it("não falam em cardápio: garagem, loja de roupa e prestador não têm um", () => {
    for (const f of ["src/app/painel/divulgar/page.tsx", "src/components/painel/status-banner.tsx"]) {
      expect(readFileSync(f, "utf8").includes("cardápio"), f).toBe(false);
    }
  });
});

/** Ajuda, privacidade e guia da área de pacientes: dizem o que o app faz, com os nomes que estão nas telas */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CLIENTS_KEEP_DAYS } from "@/lib/legal";
import { helpFaq } from "@/lib/help";
import { MONTHLY_ONCE, MONTHS } from "@/lib/monthly";
import { ENDING_DAYS } from "@/lib/clients/plan-rules";
import { STORE_SECTIONS } from "@/lib/store-sections";

vi.mock("@/lib/settings", () => ({
  getSettings: async () => ({ platformName: "Vitraa", legalName: "", legalDocument: "", legalCity: "", supportEmail: "ajuda@exemplo.invalid", supportPhone: "" }),
}));
vi.mock("@/lib/courier/gate", () => ({ network: async () => ({ mode: "ON", cities: [], signupPaused: false, ready: true }) }));
vi.mock("@/lib/db", () => ({ db: {} }));
const { default: Privacidade } = await import("@/app/(site)/privacidade/page");
const { default: Termos } = await import("@/app/(site)/termos/page");

const source = (dir: string): string =>
  readdirSync(dir, { withFileTypes: true })
    .map((f) => (f.isDirectory() ? source(join(dir, f.name)) : /\.tsx?$/.test(f.name) && f.name !== "help.ts" ? readFileSync(join(dir, f.name), "utf8") : ""))
    .join("\n");
const code = source("src");
/** "Novo paciente" a tela monta com o nome de quem a profissão atende. Frase com minúscula é exemplo do que se escreve ao Assistente */
const onScreen = (n: string) => /^[a-z]/.test(n) || code.includes(n.replace(/ paciente$/, " ${kit.people.one.toLowerCase()}")) || code.includes(n);
const quoted = (t: string) => [...t.matchAll(/“([^”]+)”/g)].map((m) => m[1]);
const linkDays = (file: string) => Number(/const LINK_DAYS = (\d+);/.exec(readFileSync(file, "utf8"))?.[1]);

const sections = helpFaq({ platformName: "Vitraa", billingEnabled: false, walletEnabled: false, emailEnabled: true });
const patients = sections.find((s) => s.id === "pacientes")?.items ?? [];
const store = sections.find((s) => s.id === "lojistas")!.items;
const mine = [...patients, ...store.filter((i) => /profissão|Desfazer|mudanças/.test(i.q))];
const a = (q: RegExp) => mine.find((i) => q.test(i.q))?.a ?? "";

describe("ajuda de quem atende pacientes", () => {
  it("responde os oito assuntos, curto, sem travessão e numa tela que existe", () => {
    for (const q of [/profissão/, /Como cadastro um paciente/, /preench/i, /chamo de volta/, /por mês/, /relatório/i, /Assistente.*mudanças/, /apago/i]) expect(a(q), String(q)).not.toBe("");
    for (const i of mine) {
      expect(i.a.length, i.q).toBeLessThanOrEqual(520);
      expect(`${i.q} ${i.a}`).not.toMatch(/[—–]|prontuário|garant/i);
      const [path, query] = i.link!.href.split("#")[0].split("?");
      expect(["src/app", "src/app/(site)"].some((d) => existsSync(join(d, path, "page.tsx"))), i.link!.href).toBe(true);
      if (path === "/painel/loja") expect(STORE_SECTIONS.map((x) => x.id as string)).toContain(new URLSearchParams(query).get("secao"));
      else if (query) expect(readFileSync(join("src/app", path, "page.tsx"), "utf8"), i.link!.href).toContain(`?${query}`);
    }
  });

  it("os botões citados existem no app, com o mesmo nome", () => {
    const names = mine.flatMap((i) => quoted(i.a));
    expect(names.length).toBeGreaterThan(15);
    expect(names.filter((n) => !onScreen(n))).toEqual([]);
  });

  it("os prazos são os do código", () => {
    expect(a(/preench/i)).toContain(`${linkDays("src/lib/clients/intake.ts")} dias`);
    expect(a(/relatório/i)).toContain(`${linkDays("src/lib/clients/report.ts")} dias`);
    expect(a(/por mês/)).toContain(`${ENDING_DAYS} dias`);
    expect(a(/por mês/)).toContain(`${MONTHS.slice(0, -1).join(", ")} ou ${MONTHS.at(-1)} meses`);
  });

  it("por mês: preço do período inteiro e nada cobrado sozinho, como a loja diz ao cliente", () => {
    expect(MONTHLY_ONCE).toMatch(/período todo.*Nada é cobrado sozinho/);
    expect(a(/por mês/)).toMatch(/período todo/);
    expect(a(/por mês/)).toMatch(/nada é cobrado sozinho/i);
  });

  it("apagar: diz que o app só apaga ficha vazia, e o que fazer com a outra", () => {
    expect(a(/apago/i)).toMatch(/vazia/);
    expect(a(/apago/i)).toContain("“Arquivar”");
    expect(a(/apago/i)).toMatch(/exclui a conta/);
  });

  it("o Assistente faz ordem clara na hora, e só o cadastro espera o toque", () => {
    expect(a(/Assistente.*mudanças/)).toMatch(/na hora/);
    expect(a(/Assistente.*mudanças/)).toContain("“Desfazer”");
    // o Desfazer fica guardado na aba: recarregar não perde
    expect(a(/Assistente.*mudanças/)).not.toMatch(/antes de sair da tela/);
    expect(a(/Assistente.*mudanças/)).toMatch(/não apaga, não cobra/);
    expect(a(/Assistente.*mudanças/)).toMatch(/dado de saúde/);
    const old = store.find((i) => /Não sei como cadastrar/.test(i.q))!.a;
    expect(old).not.toMatch(/, e nada entra na loja sem você tocar no botão\.$/);
  });
});

describe("privacidade: ficha de paciente", async () => {
  const html = renderToStaticMarkup(await Privacidade());
  const part = (html.match(/<h2 id="pacientes"[^>]*>[\s\S]*?(?=<h2)/)?.[0] ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

  it("diz o que fica sem cifra: acompanhamento e situação da consulta também", () => {
    expect(part).not.toMatch(/Tudo é cifrado, menos o nome, o WhatsApp e as datas/);
    expect(part).toMatch(/[Ss]em cifra ficam[^.]*nome[^.]*WhatsApp[^.]*consulta[^.]*acompanhamento/);
  });
  it("não diz que o Vitraa não consegue ler, e conta que não há tela para isso", () => {
    expect(part).toMatch(/chave/);
    expect(part).toMatch(/equipe do Vitraa não tem tela/);
    expect(part).not.toMatch(/impossível|ninguém consegue|nem o Vitraa consegue/);
  });
  it("relatório e formulário: prazo do link e o nome que está na tela do pedido", () => {
    expect(part).toContain(`${linkDays("src/lib/clients/report.ts")} dias`);
    expect(part).toContain(`${linkDays("src/lib/clients/intake.ts")} dias`);
    expect(code).toContain(">Adiante seu atendimento<");
    expect(part).toContain("Adiante seu atendimento");
  });
  it("apagar, cópia baixada e aviso de voltar", () => {
    expect(part).toMatch(/só apaga (?:sozinha )?ficha vazia/);
    expect(part).toMatch(/baixar.*sem cifra/i);
    expect(part).toMatch(/só quem marcou pelo app a última consulta concluída[^.]*sem o nome dela nem o assunto/);
  });
  it("loja que sai do app: baixar até o prazo do código, e os links param", () => {
    expect(part).toMatch(new RegExp(`sai do app por outro motivo, em ${CLIENTS_KEEP_DAYS} dias: até lá, ela só pode baixar a cópia, e os links que enviou param na hora`));
  });
  it("o aceite diz o que é cifrado, sem dizer que é tudo, e o link abre na parte certa", () => {
    const form = readFileSync("src/components/painel/clients/start-form.tsx", "utf8");
    expect(form).not.toMatch(/tudo cifrado/);
    expect(form).toContain("Saúde, avaliações, planos e relatórios ficam cifrados.");
    expect(form).toContain('href="/privacidade#pacientes"');
  });
  it("não promete valor legal", () => expect(part).not.toMatch(/[—–]|validade|prontuário|conforme a LGPD|garanti/i));
  it("o assistente que faz mudanças entra na lista da inteligência artificial", () => {
    expect(html.replace(/\s+/g, " ")).toMatch(/assistente do cadastro.{0,700}as ordens que ela escreve/);
  });
  it("os termos dizem de quem é a guarda", async () => {
    const t = renderToStaticMarkup(await Termos()).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(t).toMatch(/fichas de pacientes.*responsável/i);
  });
});

describe("guia da nutricionista", () => {
  const md = existsSync("docs/PAINEL-NUTRICIONISTA.md") ? readFileSync("docs/PAINEL-NUTRICIONISTA.md", "utf8") : "";
  it("cinco passos, uma página, sem travessão nem segredo", () => {
    expect([...md.matchAll(/^\d+\. /gm)]).toHaveLength(5);
    expect(md.split(/\s+/).length).toBeLessThanOrEqual(750);
    expect(md).not.toMatch(/[—–]|[A-Z]+_SECRET|postgres|prontuário válido/);
    expect(md).toMatch(/advogado/);
  });
  it("os botões citados existem no app", () => {
    expect(quoted(md).length).toBeGreaterThan(8);
    expect(quoted(md).filter((n) => !onScreen(n))).toEqual([]);
  });
});

/** Código guardado por 12 meses depois que a conta é excluída: o que os textos dizem bate com o que o código faz? */
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/settings", () => ({
  getSettings: async () => ({ platformName: "Vitraa", legalName: "", legalDocument: "", legalCity: "", supportEmail: "ajuda@exemplo.invalid", supportPhone: "" }),
}));
vi.mock("@/lib/courier/gate", () => ({ network: async () => ({ mode: "ON", cities: [], signupPaused: false, ready: true }) }));
vi.mock("@/lib/db", () => ({ db: {} }));

const { default: Privacidade } = await import("@/app/(site)/privacidade/page");
const { default: Termos } = await import("@/app/(site)/termos/page");
const { default: Excluir } = await import("@/app/(site)/excluir-conta/page");
const { helpFaq } = await import("@/lib/help");
const { SUPPORT_SYSTEM } = await import("@/lib/support-inbox/agent");
const legal = await import("@/lib/legal");
const { MARK_MONTHS } = await import("@/lib/erased-marks");

const html = async (page: () => Promise<React.ReactElement>) => renderToStaticMarkup(await page());
const plain = (h: string) => h.replace(/<\/(li|p|h2)>/g, "\n").replace(/<[^>]+>/g, "").replace(/&quot;|&ldquo;|&rdquo;/g, '"').replace(/&amp;/g, "&").replace(/[^\S\n]+/g, " ");
/** do título com este id até o próximo título */
const section = (h: string, id: string) => h.match(new RegExp(`<h2 id="${id}"[^>]*>[\\s\\S]*?(?=<h2|</article>)`))?.[0] ?? "";

const privacy = await html(Privacidade);
const leave = await html(Excluir);
const code = plain(section(privacy, "codigo"));
const kept = plain(section(leave, "fica"));
const terms = plain(await html(Termos));
const faq = helpFaq({ platformName: "Vitraa", billingEnabled: false, walletEnabled: false, emailEnabled: true }).flatMap((s) => s.items);
const howToLeave = faq.find((i) => /excluo minha conta/.test(i.q))!.a;
const agentLine = SUPPORT_SYSTEM.split("\n").find((l) => l.includes("código embaralhado")) ?? "";
const perfil = readFileSync("src/app/(site)/perfil/page.tsx", "utf8");
const painel = readFileSync("src/app/painel/conta/page.tsx", "utf8");
const docs = ["docs/MARCA-CONTA-APAGADA.md", "docs/PUBLICAR-LOJAS.md", "docs/play-store/README.md"].map((f) => readFileSync(f, "utf8"));

describe("código de conta excluída nos textos", () => {
  it("o prazo escrito é o do código, em toda parte", () => {
    for (const t of [code, kept, howToLeave, agentLine, legal.ERASED_BUYER_TEXT, legal.ERASED_STORE_TEXT, ...docs]) expect(t).toContain(`${MARK_MONTHS} meses`);
  });

  it("privacidade: o que vira código, para quê e o que não é feito com ele", () => {
    expect(code).toMatch(/comprou.*WhatsApp e do e-mail da conta.*nos pedidos/);
    expect(code).toMatch(/cupom de primeira compra ou de uso único/);
    expect(code).toMatch(/suspensa ou recusada.*CPF ou CNPJ.*WhatsApp.*telefone.*e-mail/);
    expect(code).toMatch(/situação normal.*não guardamos/i);
    expect(code).toMatch(/não mostra os (seus )?dados/);
    expect(code).toMatch(/não .*propaganda/);
    expect(code).toMatch(/legítimo interesse/);
  });

  it("quem lê antes de excluir sabe que o WhatsApp dos pedidos também vira código", () => {
    for (const t of [legal.ERASED_BUYER_TEXT, kept, howToLeave, agentLine]) expect(t).toMatch(/WhatsApp .*(dos|nos) pedidos/);
  });

  it("privacidade: diz com o que o código é comparado, e o prazo aparece em Por quanto tempo", () => {
    expect(code).not.toMatch(/só é comparado com um cadastro ou pedido novo/);
    expect(code).toMatch(/comparado com os dados de quem usa o app com conta, faz um pedido ou tem loja/);
    expect(privacy.match(/<h2>Por quanto tempo<\/h2>[\s\S]*?(?=<h2)/)?.[0]).toMatch(/12 meses[\s\S]*href="#codigo"|href="#codigo"[\s\S]*12 meses/);
  });

  it("termos: o cupom vale por cliente, não por conta", () => {
    expect(terms).not.toMatch(/uma vez por conta/);
    expect(terms).toMatch(/uso único vale uma vez por cliente/);
    expect(terms).toMatch(/primeira compra .*ainda não comprou/);
  });

  it("admin: a confirmação de excluir diz o que fica", () => {
    expect(readFileSync("src/app/admin/usuarios/page.tsx", "utf8")).toContain("fica um código por 12 meses");
  });

  it("privacidade: uma pessoa decide sobre a loja, o cupom é recusado na hora e dá para pedir revisão", () => {
    expect(code).toMatch(/não é aprovado nem recusado pelo sistema: uma pessoa .*decide/);
    expect(code).toMatch(/cupom .*recusado na hora/);
    expect(code).toMatch(/revisão/);
    expect(section(privacy, "codigo")).toContain("mailto:ajuda@exemplo.invalid");
  });

  it("quem lê o prazo ou os direitos também acha o código", () => {
    expect(privacy.match(/href="#codigo"/g)?.length).toBeGreaterThanOrEqual(2);
    expect(leave).toContain('href="/privacidade#codigo"');
  });

  it("nenhum texto diz que tudo sai, que é anônimo ou que não dá para reverter o código", () => {
    for (const t of [plain(privacy), plain(leave), howToLeave, SUPPORT_SYSTEM, legal.ERASED_BUYER_TEXT, legal.ERASED_STORE_TEXT, perfil, painel, ...docs]) {
      expect(t).not.toMatch(/an[oô]nim[oa]s?\b|anonimizad[oa]|irrevers[ií]vel|imposs[ií]vel/i);
      expect(t).not.toMatch(/sem (os )?seus dados( pessoais)?\b|Seus dados saem do Vitraa/i);
    }
  });

  it("textos curtos e sem travessão", () => {
    for (const t of [legal.ERASED_BUYER_TEXT, legal.ERASED_STORE_TEXT]) expect(t.length).toBeLessThan(230);
    for (const t of [code, kept, howToLeave, legal.ERASED_BUYER_TEXT, legal.ERASED_STORE_TEXT]) expect(t).not.toMatch(/[—–]|hash|HMAC/);
  });

  it("quem confirma a exclusão lê antes o que fica: no perfil e no painel", () => {
    for (const s of [perfil, painel]) {
      expect(s).toContain("{ERASED_BUYER_TEXT}");
      expect(s).toContain("{ERASED_STORE_TEXT}");
      expect(s).toContain('href="/privacidade#codigo"');
    }
  });

  it("atendimento: sabe explicar, não confirma se existe código de alguém e passa a revisão para uma pessoa", () => {
    expect(agentLine).toMatch(/cupom/);
    expect(agentLine).toMatch(/nunca diga se existe/i);
    expect(agentLine).toMatch(/responsável/);
  });

  it("privacidade: diz o que a loja de roupa manda para a IA nas peças", () => {
    const ai = plain(privacy).split("\n").find((l) => l.includes("Ferramentas do painel do lojista")) ?? "";
    expect(ai).toMatch(/fotos de peças novas \(junto com os nomes das seções\)/);
    expect(ai).toMatch(/frase escrita na busca de Peças, só quando o app não entende sozinho/);
    for (const x of ["nome", "seção", "tamanhos", "cores", "preço", "quantidade"]) expect(ai.match(/nome, seção[^)]*das peças/)?.[0]).toContain(x);
    expect(ai).toMatch(/o que parece nome ou telefone de cliente/);
  });

  it("versão nova dos termos, e a rede de motoboys continua na dela", () => {
    expect(legal.TERMS_VERSION).toBe("2026-12-30c");
    expect(legal.TERMS_UPDATED).toBe("30 de dezembro de 2026");
    expect(legal.COURIER_TERMS_VERSION).toBe("2026-12-27b");
    for (const h of [privacy, leave]) expect(h).toContain(`Atualizado em ${legal.TERMS_UPDATED}`);
  });
});

/** Textos legais, ajuda, robots e sitemap da rede de motoboys: o que dizem bate com o que o código faz? */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_FIXES } from "@/lib/courier/check-view";

const state = vi.hoisted(() => ({ mode: "ON" as "OFF" | "SIGNUP" | "ON", dbDown: false }));
vi.mock("@/lib/settings", () => ({
  getSettings: async () => ({ platformName: "Vitraa", legalName: "", legalDocument: "", legalCity: "", supportEmail: "ajuda@exemplo.invalid", supportPhone: "" }),
}));
vi.mock("@/lib/courier/gate", () => ({ network: async () => ({ mode: state.mode, cities: ["rinopolis"], signupPaused: false, ready: true }) }));
vi.mock("@/lib/billing", () => ({ visibleStoreWhere: async () => ({}) }));
vi.mock("@/lib/city", () => ({ listingStoreWhere: async () => ({}) }));
vi.mock("@/lib/db", () => ({
  db: {
    store: { findMany: async () => { if (state.dbDown) throw new Error("fora do ar"); return [{ slug: "pizzaria", updatedAt: new Date(0) }]; } },
    category: { findMany: async () => [{ slug: "pizzarias" }] },
  },
}));

const { default: Termos } = await import("@/app/(site)/termos/page");
const { default: Privacidade } = await import("@/app/(site)/privacidade/page");
const { default: Excluir } = await import("@/app/(site)/excluir-conta/page");
const { default: robots } = await import("@/app/robots");
const { default: sitemap } = await import("@/app/sitemap");
const { helpFaq } = await import("@/lib/help");
const legal = await import("@/lib/legal");
const { ANSWER_BY, ANSWER_DAYS, bannedIn, SEAL_TEXT } = await import("@/lib/courier/rules");
const { FILE_FRESH_MS, FILE_KEEP_MS } = await import("@/lib/courier/files");
const { default: Ajuda } = await import("@/app/(site)/ajuda/page");
const { APPEAL_DAYS, DEFENSE_DAYS } = await import("@/lib/courier/cases");

const html = async (page: () => Promise<React.ReactElement>) => renderToStaticMarkup(await page());
const plain = (h: string) => h.replace(/<\/(li|p|h2)>/g, "\n").replace(/<[^>]+>/g, "").replace(/&quot;|&ldquo;|&rdquo;/g, '"').replace(/&amp;/g, "&").replace(/[^\S\n]+/g, " ");
/** o trecho da rede: do título com o id até o próximo título */
const network = (h: string) => plain(h.match(/<h2 id="motoboys"[^>]*>[\s\S]*?(?=<h2|<\/article>)/)?.[0] ?? "");

const pages = { termos: await html(Termos), privacidade: await html(Privacidade), excluir: await html(Excluir) };
const terms = network(pages.termos);
const privacy = network(pages.privacidade);
const leave = network(pages.excluir);

describe("textos legais", () => {
  it.each(Object.entries(pages))("%s: nenhuma palavra proibida", (_, h) => {
    expect(bannedIn(plain(h))).toEqual([]);
  });

  it("com a rede desligada, cada trecho diz que ela ainda não abriu", async () => {
    const soon = "A rede de motoboys ainda não está aberta.";
    for (const t of [terms, privacy, leave]) expect(t).not.toContain(soon);
    state.mode = "OFF";
    for (const page of [Termos, Privacidade, Excluir]) expect(network(await html(page))).toContain(soon);
    state.mode = "ON";
  });

  it("cada página tem um trecho da rede, com endereço próprio", () => {
    for (const t of [terms, privacy, leave]) expect(t.length).toBeGreaterThan(200);
    // quem chega pelo link não pode achar o título embaixo da barra do topo
    for (const h of Object.values(pages)) expect(h).toMatch(/<h2 id="motoboys" class="scroll-mt-24">/);
  });

  it("os títulos numerados dos termos seguem a ordem, sem buraco", () => {
    const n = [...pages.termos.matchAll(/<h2[^>]*>(\d+)\./g)].map((m) => Number(m[1]));
    expect(n).toEqual(n.map((_, i) => i + 1));
    expect(n).toHaveLength(10);
  });

  it("o Vitraa só aproxima: não emprega, não define preço, não recebe nem repassa", () => {
    expect(plain(pages.termos)).toContain("Não vende produtos nem faz entregas");
    expect(plain(pages.termos)).toContain("quem contrata e paga é a loja");
    for (const s of ["Não é empregador", "não define preço", "não recebe nem repassa dinheiro", "gratuito", "Não é garantia de conduta", "inclusive a trabalhista"]) expect(terms).toContain(s);
  });

  it("quem responde pelo quê: o mesmo sentido no cadastro, na loja, nos termos e na ajuda, sem dizer que alguém perde direito", () => {
    const help = helpFaq({ platformName: "Vitraa", billingEnabled: false, walletEnabled: false, emailEnabled: true, courierNetwork: true }).flatMap((s) => s.items).find((i) => /acidente/.test(i.q))!.a;
    for (const t of [legal.COURIER_DUTY_TEXT.join(" "), legal.STORE_DUTY_TEXT.join(" "), terms, help]) {
      for (const s of [/pagamento, impostos, INSS, seguro e papéis/, /não responde por acidente, multa, dano à moto, ao pedido ou a outras pessoas/, /responde pelo que ele mesmo f/, /não tira (nenhum )?direito/]) expect(t).toMatch(s);
      expect(t).not.toMatch(/isent|renunci|abr[eo] mão|em nenhuma hipótese|qualquer responsabilidade/i);
      expect(bannedIn(t)).toEqual([]);
    }
    expect(legal.COURIER_DUTY_SHORT.length).toBeLessThanOrEqual(200);
    expect(legal.DUTY_ACCEPT).not.toMatch(/mão|isent|renunci/i);
  });

  it("curso, placa vermelha e vistoria não impedem ninguém: a loja vê a situação", () => {
    expect(terms).toMatch(/Curso de motofrete, placa vermelha e vistoria não impedem/);
    expect(terms).toMatch(/a loja vê a situação/i);
  });

  it("a conferência é automática: quem lê, para quê, o que não faz e como pedir uma pessoa", () => {
    expect(privacy).toContain(legal.AI_CHECK_TEXT);
    // o motoboy também precisa achar isto na lista de com quem os dados são compartilhados
    expect(plain(pages.privacidade).split("Rede de motoboys\n")[0]).toMatch(/documentos do cadastro de motoboy/i);
    expect(privacy).toMatch(/não usa essas imagens para treinar/);
    expect(privacy).toMatch(/30 dias/);
    expect(privacy).toMatch(/não compara rostos/i);
    expect(privacy).toMatch(/suspeita .* uma pessoa/i);
    // o que o registro guarda de verdade, e quando ilegível deixa de ser com o agente
    for (const kept of ["o motivo", "sinais de que um arquivo parece alterado", "o nome do sistema", "a validade da CNH"]) expect(privacy).toContain(kept);
    expect(privacy).toContain(`quando não dá para ler, pedimos outro arquivo e, depois de ${MAX_FIXES} pedidos, decide uma pessoa`);
    expect(privacy).toMatch(/volta sozinho para a conferência quando o último arquivo chega.*aceite que você já deu/);
    expect(privacy).toMatch(/menos de 21 anos ou menos de 2 anos de habilitação na categoria A.*responde sozinho que ainda não dá para entrar.*próximos envios é uma pessoa.*Quero que uma pessoa confira/);
    expect(privacy).toMatch(/vencida, sem EAR ou sem categoria A.*CNH nova.*CPF ou o nascimento.*uma pessoa/);
    expect(privacy).toMatch(/qual exigência a CNH não cumpria.*sem a data de nascimento/);
    expect(privacy).toMatch(/próprio aparelho avisa se a foto parece escura.*Essa conta não sai dele/);
    expect(terms).toMatch(/inteligência artificial/);
    expect(terms).toMatch(/revisão por uma pessoa/);
    for (const h of Object.values(pages)) expect(network(h)).not.toMatch(/referência|não usamos inteligência/);
    for (const [name, h] of Object.entries(pages)) expect((plain(h).match(/reconhecimento facial|biometr/gi) ?? []).length, name).toBe(name === "privacidade" ? 1 : 0);
  });

  it("o selo diz o que foi conferido e o que não foi", () => {
    for (const t of [terms, JSON.stringify(helpFaq({ platformName: "Vitraa", billingEnabled: false, walletEnabled: false, emailEnabled: true, courierNetwork: true }))]) {
      expect(t).toContain(SEAL_TEXT);
      expect(t).toMatch(/rosto/);
    }
  });

  it("IP: guardado no aceite, e nenhuma frase diz o contrário", () => {
    expect(privacy).toMatch(/endereço IP/);
    expect(plain(pages.privacidade)).not.toContain("nunca o IP em si");
    expect(plain(pages.privacidade)).toMatch(/exceção é o aceite na rede de motoboys/);
  });

  it("entregador pode ser contratado para o dia", () => {
    expect(plain(pages.privacidade)).toContain("da equipe ou um motoboy contratado para o dia");
  });

  it("prazos escritos são os do código", () => {
    for (const s of ["30 dias", "90 dias", "6 meses", "12 meses", "2 anos", "5 anos"]) expect(privacy).toContain(s);
    expect(privacy).toContain(`${APPEAL_DAYS} dias`);
    expect(terms).toContain(`${DEFENSE_DAYS} dias`);
  });

  it("quem exclui a conta com algo em aberto: o código do CPF que fica, por quanto tempo e se impede novo cadastro", () => {
    expect(privacy).toMatch(/documento sob suspeita ou caso grave em aberto: só um código do CPF, por até 90 dias, e nesse prazo ele não entra em um novo cadastro/);
    expect(privacy).toMatch(/exigência da CNH em aberto.*só um código do CPF, por até 90 dias.*não impede um novo cadastro: só faz uma pessoa conferir\. Se ela aprovar, o código é apagado/);
    expect(leave).toMatch(/documento sob suspeita.*para impedir novo cadastro/);
    expect(leave).toMatch(/exigência da CNH em aberto.*90 dias.*não impede/);
  });

  it("documentos: 5 dias no app e o histórico do banco, escritos na privacidade", () => {
    expect(FILE_KEEP_MS).toBeLessThanOrEqual(5 * 86_400_000);
    expect(legal.DOCS_DELETE_TEXT).toContain("no máximo, em 5 dias");
    expect(legal.DB_HISTORY_TEXT).toContain(`por mais ${legal.DB_HISTORY_DAYS} dia`);
    expect(privacy).toContain(`${legal.DOCS_DELETE_TEXT} ${legal.DB_HISTORY_TEXT}`);
  });

  it("resposta do cadastro: o mesmo prazo em toda parte, e ele cabe na vida dos documentos", async () => {
    // mandado com documentos de quase um dia, o cadastro ainda precisa ser respondido antes de a faxina apagar
    expect(FILE_FRESH_MS + ANSWER_DAYS * 86_400_000).toBeLessThanOrEqual(FILE_KEEP_MS);
    expect(ANSWER_BY).toBe("em até 3 dias");
    expect(privacy).toMatch(new RegExp(`poucos minutos.*${ANSWER_BY}`));
    const help = JSON.stringify(helpFaq({ platformName: "Vitraa", billingEnabled: false, walletEnabled: false, emailEnabled: true, courierNetwork: true }));
    expect(help).toMatch(new RegExp(`poucos minutos.*${ANSWER_BY}`));
  });

  it("excluir a conta: contrato fechado fica, cifrado, e os dias futuros são desmarcados", () => {
    expect(leave).toMatch(/dias marcados.*desmarcados/i);
    expect(leave).toMatch(/contratos fechados.*cifrados.*5 anos/i);
  });

  it("a data das três páginas é a mesma", () => {
    for (const h of Object.values(pages)) expect(h).toContain(`Atualizado em ${legal.TERMS_UPDATED}`);
  });
});

describe("ajuda", () => {
  const base = { platformName: "Vitraa", billingEnabled: false, walletEnabled: false, emailEnabled: true };
  const section = helpFaq({ ...base, courierNetwork: true }).find((s) => s.id === "motoboys")!;

  it("rede desligada: igual a hoje", () => {
    expect(helpFaq({ ...base, courierNetwork: false })).toEqual(helpFaq(base));
    expect(JSON.stringify(helpFaq(base))).not.toMatch(/motoboy/i);
  });

  it("a página mostra a seção conforme a rede", async () => {
    try {
      for (const [mode, shown] of [["OFF", false], ["SIGNUP", true], ["ON", true]] as const) {
        state.mode = mode;
        expect((await html(Ajuda)).includes("Rede de motoboys"), mode).toBe(shown);
      }
    } finally {
      state.mode = "ON";
    }
  });

  it("rede no ar: uma seção a mais, com o lado do motoboy e o da loja, e o resto igual", () => {
    const on = helpFaq({ ...base, courierNetwork: true });
    expect(section.title).toBe("Rede de motoboys");
    expect(on.filter((s) => s !== on.find((x) => x.id === "motoboys"))).toEqual(helpFaq(base));
    const text = section.items.map((i) => `${i.q} ${i.a}`).join("\n");
    expect(bannedIn(text)).toEqual([]);
    expect(text).toMatch(/não impedem/);
    expect(text).toMatch(/A loja paga direto/);
    expect(text).toMatch(/inteligência artificial/);
    expect(text).toMatch(/revisão por uma pessoa/);
    expect(text).not.toMatch(/pessoa do Vitraa olhou/);
    expect(section.items.some((i) => i.link?.href === "/motoboys")).toBe(true);
    expect(section.items.some((i) => i.link?.href === "/painel/motoboys")).toBe(true);
  });

  it("resposta curta: ninguém lê um paredão no celular", () => {
    for (const i of section.items) expect(i.a.length, i.q).toBeLessThanOrEqual(330);
  });
});

describe("robots e sitemap", () => {
  beforeEach(() => void Object.assign(state, { mode: "ON", dbDown: false }));
  const paths = async () => (await sitemap()).map((e) => new URL(e.url).pathname);

  it("robots: as telas da pessoa ficam fora; o perfil público não, para o noindex dele ser lido", () => {
    const { disallow } = robots().rules as { disallow: string[] };
    expect(disallow).toEqual(expect.arrayContaining(["/motoboys/meu", "/motoboys/cadastro", "/motoboys/combinado", "/painel", "/perfil"]));
    expect(disallow.filter((d) => d === "/motoboys" || d === "/motoboys/" || d.startsWith("/m/") || d === "/m")).toEqual([]);
  });

  it("sitemap: /motoboys só com a rede fora do OFF, e nenhuma outra página dela", async () => {
    const on = await paths();
    expect(on.filter((p) => /^\/(m|motoboys)(\/|$)/.test(p))).toEqual(["/motoboys"]);
    state.mode = "SIGNUP";
    expect(await paths()).toEqual(on);
    state.mode = "OFF";
    expect(await paths()).toEqual(on.filter((p) => p !== "/motoboys"));
  });

  it("banco fora do ar: as páginas fixas de sempre", async () => {
    state.dbDown = true;
    expect(await paths()).toEqual(["/", "/buscar", "/cupons", "/cadastro/empresa", "/baixar", "/ajuda", "/termos", "/privacidade", "/excluir-conta"]);
  });
});

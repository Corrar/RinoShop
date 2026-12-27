/** Código de entrega, posição de quem entrega e anotações: o que os textos dizem bate com o que o código faz? */
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/settings", () => ({
  getSettings: async () => ({ platformName: "Vitraa", legalName: "", legalDocument: "", legalCity: "", supportEmail: "ajuda@exemplo.invalid", supportPhone: "" }),
}));
vi.mock("@/lib/courier/gate", () => ({ network: async () => ({ mode: "OFF", cities: [], signupPaused: false, ready: true }) }));
vi.mock("@/lib/db", () => ({ db: {} }));

const { default: Privacidade } = await import("@/app/(site)/privacidade/page");
const { default: Termos } = await import("@/app/(site)/termos/page");
const { helpFaq } = await import("@/lib/help");
const { HANDOFF_KEEP_DAYS } = await import("@/lib/handoff");
const { bannedIn } = await import("@/lib/courier/rules");

const html = async (page: () => Promise<React.ReactElement>) => renderToStaticMarkup(await page());
const plain = (h: string) => h.replace(/<\/(li|p|h2)>/g, "\n").replace(/<[^>]+>/g, "").replace(/&quot;|&ldquo;|&rdquo;/g, '"').replace(/&amp;/g, "&").replace(/[^\S\n]+/g, " ");
const privacy = plain(await html(Privacidade));
const terms = plain(await html(Termos));
/** o item da lista que começa com este título */
const item = (title: string) => privacy.split("\n").find((l) => l.trim().startsWith(title)) ?? "";
const faq = helpFaq({ platformName: "Vitraa", billingEnabled: false, walletEnabled: false, emailEnabled: true }).flatMap((s) => s.items);
const answer = (q: string) => faq.find((i) => i.q === q)?.a ?? "";

describe("código de entrega", () => {
  it("privacidade: quem vê, quando sai e o que fica gravado", () => {
    const t = item("Código de entrega:");
    expect(t).toMatch(/4 números/);
    expect(t).toMatch(/não aparece no painel da loja nem para quem entrega/);
    expect(t).toMatch(/é apagado quando o pedido é entregue/);
    expect(t).toMatch(/com quem ficou.*você e a loja/);
    expect(t).toContain(`${HANDOFF_KEEP_DAYS} dias`);
    expect(t).toMatch(/quem confirmou a entrega/);
  });

  it("termos: dizer o código confirma que recebeu", () => {
    expect(terms).toMatch(/código de 4 números.*só com o pedido na mão/);
  });

  it("ajuda: para que serve e o que fazer sem ele", () => {
    expect(answer("Para que serve o código de entrega?")).toMatch(/4 números.*tela do pedido/);
    expect(answer("Para que serve o código de entrega?")).toMatch(/só com o pedido na mão.*não aparece no painel da loja nem para quem entrega/);
    expect(answer("Não tenho o código na hora, e agora?")).toMatch(/pede para a loja confirmar/);
    for (const i of faq.filter((x) => /código de entrega|código na hora|Quem faz a entrega/.test(x.q))) expect(i.a.length, i.q).toBeLessThanOrEqual(330);
  });
});

describe("posição de quem entrega", () => {
  const t = item("Posição de quem entrega:");

  it("só com permissão, só do pedido escolhido, só a caminho e com o app aberto", () => {
    for (const s of [/permiti/, /pedido que .*escolheu/, /a caminho/, /app aberto/, /a hora/, /não .*trajeto/i]) expect(t).toMatch(s);
  });

  it("quem vê e quando é apagada", () => {
    expect(t).toMatch(/[Ss]ó o cliente daquele pedido \(ou quem tiver o link dele\) e a loja veem/);
    expect(t).toMatch(/para de compartilhar.*entregue.*cancelado.*troca de entregador/);
    // sobra de mais de 1 dia, numa faxina que roda uma vez por dia
    expect(t).toMatch(/em até 2 dias/);
  });

  it("a do cliente continua só no aparelho, e o texto separa as duas", () => {
    const mine = item("Localização (opcional):");
    expect(mine).toMatch(/fica só nele, por até 30 minutos, e não é guardada nos nossos servidores/);
    expect(mine).toMatch(/quem entrega é outro caso/);
  });
});

describe("app de quem entrega", () => {
  it("anotações: só quem anotou vê, e saem com a anotação ou com a conta", () => {
    expect(item("Gastos e ganhos de quem entrega:")).toMatch(/[Ss]ó quem anotou vê.*apaga a anotação ou a conta/);
  });

  it("rota: o Google Maps recebe o endereço da entrega", () => {
    expect(privacy).toMatch(/toca na rota.*Google Maps.*endereço da entrega/);
  });

  it("ponto da entrega no mapa: o que vai ao OpenStreetMap, o que não vai, e quando sai", () => {
    expect(privacy).toMatch(/nosso servidor manda ao OpenStreetMap a rua, o número, a cidade e o estado da entrega\. O bairro e os campos de nome, telefone, complemento e referência não vão/);
    expect(privacy).toMatch(/campos de nome, telefone, complemento e referência não vão/);
    const t = item("Pedido oferecido a quem entrega:");
    expect(t).toMatch(/aceitou ou disse que não pode/);
    expect(t).toMatch(/ponto do endereço no mapa/);
    expect(t).toMatch(/apagad.*entregue ou cancelado.*em até 2 dias.*ficou aberto.*30 dias/);
  });

  it("nenhuma palavra proibida, e a ajuda não cita a rede desligada", () => {
    expect(bannedIn(`${privacy}\n${terms}\n${faq.map((i) => i.a).join("\n")}`)).toEqual([]);
    expect(faq.map((i) => i.q + i.a).join()).not.toMatch(/motoboy/i);
  });
});

describe("rascunho do cadastro de motoboy no aparelho", () => {
  it("a privacidade diz o que fica, por quanto tempo e o que nunca fica", () => {
    const page = readFileSync("src/app/(site)/privacidade/page.tsx", "utf8").replace(/\s+/g, " ");
    for (const t of ["No cadastro de motoboy, o que você ainda não enviou fica neste aparelho por 24 horas", "nascimento", "validade da CNH", "placa", "Sai ao enviar o cadastro e ao sair da conta", "CPF, CNPJ do MEI, fotos e documentos não ficam no aparelho"]) expect(page).toContain(t);
  });
});

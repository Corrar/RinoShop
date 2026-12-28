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
    expect(t).toMatch(/6 números/);
    expect(t).toMatch(/não aparece no painel da loja nem para quem entrega/);
    expect(t).toMatch(/é apagado quando o pedido é entregue/);
    expect(t).toMatch(/com quem ficou.*você e a loja/);
    expect(t).toContain(`${HANDOFF_KEEP_DAYS} dias`);
    expect(t).toMatch(/quem confirmou a entrega/);
  });

  it("termos: dizer o código confirma que recebeu", () => {
    expect(terms).toMatch(/código de 6 números.*só com o pedido na mão/);
  });

  it("ajuda: para que serve e o que fazer sem ele", () => {
    expect(answer("Para que serve o código de entrega?")).toMatch(/6 números.*tela do pedido/);
    expect(answer("Para que serve o código de entrega?")).toMatch(/só com o pedido na mão.*não aparece no painel da loja nem para quem entrega/);
    expect(answer("Não tenho o código na hora, e agora?")).toMatch(/pede para a loja confirmar/);
    for (const i of faq.filter((x) => /código de entrega|código na hora|Quem faz a entrega/.test(x.q))) expect(i.a.length, i.q).toBeLessThanOrEqual(330);
  });
});

describe("forma de pagamento trocada na entrega", () => {
  it("privacidade: fica a forma de antes, quando e quem mudou; o cliente não vê o nome", () => {
    expect(item("Pedidos:")).toMatch(/forma de pagamento mudar na entrega, fica no pedido a forma de antes, quando mudou e quem mudou\. A loja vê quem foi; você vê a troca, sem o nome/);
  });

  it("termos: quem recebe é a loja, e a troca não muda o valor", () => {
    expect(terms).toMatch(/mudar a forma de pagamento na entrega.*formas que a loja aceita.*valor.*não muda/);
  });

  it("ajuda: cliente, quem entrega e loja, sem prometer que o Pix caiu", () => {
    const client = answer("Posso mudar a forma de pagamento na entrega?"), rider = answer("O cliente quer pagar de outro jeito. O que faço?"), shop = answer("Como sei que o pagamento mudou na entrega?");
    expect(client).toMatch(/a loja aceitar.*[Oo] valor não muda/);
    expect(client).toMatch(/avisou que pagou/);
    expect(rider).toMatch(/a caminho.*“Cliente vai pagar de outro jeito”/);
    expect(rider).toMatch(/Pix.*a loja confirma se caiu/);
    expect(shop).toMatch(/aviso.*quem mudou/);
    expect(shop).toMatch(/não marca o pedido como pago/);
  });
});

describe("posição de quem entrega", () => {
  const t = item("Posição de quem entrega:");

  it("só se a pessoa ligar, um pedido por vez, só a caminho e com o app aberto", () => {
    for (const s of [/permiti/, /um pedido por vez/, /começa desligad/, /a caminho/, /app aberto/, /a hora/, /não .*trajeto/i]) expect(t).toMatch(s);
  });

  it("a escolha vale para as próximas entregas, dá para desligar, e fica só no aparelho", () => {
    expect(t).toMatch(/nas próximas entregas, a posição liga sozinha quando ela sai para entregar.*aviso com o botão de desligar.*vale também para as próximas/);
    expect(item("No aparelho:")).toMatch(/escolhas sobre a posição.*ao sair da conta/);
    expect(answer("Como mostro ao cliente onde estou?")).toMatch(/opcional.*“Mostrar também ao cliente”.*próximas entregas.*“Desligar”/);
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

describe("rota pela Geoapify, no mapa do OpenStreetMap", () => {
  const t = item("Rota no mapa da entrega:");

  it("privacidade: o que vai à Geoapify, o que não vai e o que não guardamos", () => {
    expect(t).toMatch(/nosso servidor manda à Geoapify a rua, o número, a cidade e o estado da entrega, o ponto da loja no mapa \(ou o endereço dela\)/);
    expect(t).toMatch(/se a pessoa permitiu, a posição exata de quem entrega/);
    expect(t).toMatch(/não vão .*nome.*telefone.*bairro.*complemento.*referência.*nem o endereço IP/i);
    // contador por pedido, da faxina diária
    expect(t).toMatch(/quantas vezes a rota foi pedida.*hora da última.*30 dias/);
    expect(t).toMatch(/[Nn]ão guardamos o trajeto.*memória do servidor por até 30 minutos/);
  });

  it("diz quem é a empresa, o país e por quanto tempo ela guarda, com a política dela", async () => {
    expect(t).toMatch(/KEPTAGO LTD, do Chipre/);
    expect(t).toMatch(/Segundo ela.*24 horas.*2 meses/);
    expect(await html(Privacidade)).toContain('href="https://www.geoapify.com/privacy-policy/"');
  });

  it("limite de uso por dia: guarda códigos da conta, do pedido e da loja, não só do IP", () => {
    expect(privacy).toMatch(/limite diário da rota no mapa.*códigos derivados da sua conta, do pedido e da loja.*quantidade de usos.*até 2 dias/);
  });

  it("o mapa é sempre o do OpenStreetMap, com ou sem trajeto", () => {
    expect(privacy).toMatch(/entrega na tela do cliente e da loja vêm do OpenStreetMap, que recebe do aparelho/);
    expect(privacy).toMatch(/quem entrega.*OpenFreeMap \(Hyperknot Software, da Hungria\).*ou, se ele não carregar ou a economia de dados estiver ligada, do OpenStreetMap/);
    expect(t).toMatch(/Quando a rota não vem, .*sem o trajeto/);
  });

  it("nenhum texto diz que o mapa ou a rota vêm do Google", async () => {
    const all = `${privacy}\n${terms}\n${faq.map((i) => i.a).join("\n")}`;
    expect(all).not.toMatch(/mapa do Google|posição pode ir ao Google|conteúdo do Google Maps|Usuários Finais do Google/);
    expect(await html(Termos)).not.toContain("maps.google.com/help/terms_maps");
    for (const f of ["docs/PUBLICAR-LOJAS.md", ".env.example"]) expect(readFileSync(f, "utf8"), f).not.toMatch(/GOOGLE_ROUTES|GOOGLE_MAPS_BROWSER|Routes API|Maps JavaScript/);
  });

  it("ver a própria posição não é mostrar ao cliente, e a permissão pode sair", () => {
    const mine = item("Posição de quem entrega:");
    expect(mine).toMatch(/[Vv]er a própria posição no mapa.*não mostra nada ao cliente nem à loja/);
    expect(mine).toMatch(/tirar a permissão/);
    expect(mine).toMatch(/pode ir à Geoapify para/);
  });

  it("termos: de onde vêm o mapa e o trajeto, e que ele é uma sugestão", () => {
    expect(terms).toMatch(/mapa da entrega é feito com dados do OpenStreetMap \(no app de quem entrega, pelo OpenFreeMap\), e o trajeto é calculado pela Geoapify/);
    expect(terms).toMatch(/trajeto é uma sugestão: quem dirige segue a sinalização/);
  });

  it("ajuda: ver onde estou não mostra ao cliente, e a voz é a do aparelho, do Google Maps ou do Waze", () => {
    expect(answer("Como vejo onde estou no mapa da entrega?")).toMatch(/botão de posição.*permita.*não mostra nada ao cliente/);
    expect(answer("Como ouço as instruções do caminho?")).toMatch(/alto-falante.*desligada.*“Abrir rota no Maps”.*Waze/);
    expect(answer("Por que o mapa não mostra o caminho?")).toMatch(/“Abrir rota no Maps”/);
  });
});

describe("app de quem entrega", () => {
  it("anotações: só quem anotou vê, e saem com a anotação ou com a conta", () => {
    expect(item("Gastos e ganhos de quem entrega:")).toMatch(/[Ss]ó quem anotou vê.*apaga a anotação ou a conta/);
  });

  it("rota: o Google Maps recebe o endereço da entrega", () => {
    expect(privacy).toMatch(/toca na rota.*Google Maps ou o Waze.*endereço da entrega/);
  });

  it("no aparelho de quem entrega: ordem das entregas, app de rota e som", () => {
    expect(item("No aparelho:")).toMatch(/ordem das entregas \(só os códigos dos pedidos\), o app de rota escolhido e se a voz está ligada/);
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

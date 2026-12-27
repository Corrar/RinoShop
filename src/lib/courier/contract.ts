import { createHash } from "node:crypto";
import { localDayKey } from "@/lib/dates";
import { formatDocument } from "@/lib/document";
import { ZONE_UTC_HOURS, type StoreZone } from "@/lib/store-zone";
import { dayText, isDayKey, itemState, PAY_WHEN_TEXT, reais, STATE_LABEL, termsSummary, whenText } from "./rules";
import { parseDealTerms } from "./terms";
import type { DealTerms, Items, ItemState } from "./types";

/**
 * Texto do contrato entre a loja e o motoboy (seção 9.2 do desenho). Não usa banco, mas roda só no servidor
 * (precisa de node:crypto). MINUTA: falta um advogado revisar.
 * Mudou uma palavra do modelo? Troque MODEL_VERSION: contrato fechado guarda o texto com que foi aceito,
 * e proposta em pé pede para os dois lerem de novo (newModel, em deal.ts).
 */
export const MODEL_VERSION = "minuta-2";
/** a tela do contrato e a impressão mostram DRAFT_NOTICE enquanto o modelo for minuta */
export const isDraftModel = (version: string) => version.startsWith("minuta");
export const DRAFT_NOTICE = "Minuta para revisão. Ainda não vale como contrato.";

const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

/** O mesmo conteúdo dá sempre o mesmo texto: chaves em ordem, só número inteiro, nada de undefined nem objeto especial */
export function canonical(v: unknown): string {
  if (v === null || typeof v === "string" || typeof v === "boolean") return JSON.stringify(v);
  if (Number.isSafeInteger(v)) return String(v);
  if (Array.isArray(v)) return `[${Array.from(v, canonical).join(",")}]`;
  if (typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype) {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(",")}}`;
  }
  throw new Error(`Valor sem texto fixo: ${typeof v}`);
}

/** Código dos termos: igual nos dois aceites */
export const termsHash = (t: DealTerms): string => sha256(canonical(t));

/* ---------- dados encobertos, antes de fechar ---------- */

/** "***.982.247-**" · "**.222.333/0001-**" */
export function maskDoc(d: string): string {
  if (/^\d{11}$/.test(d)) return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
  if (/^\d{14}$/.test(d)) return `**.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-**`;
  return "***";
}

/** "João Pereira da Silva" → "João P*** S***" */
export function maskName(n: string): string {
  const [first = "", ...rest] = n.trim().split(/\s+/);
  return [first, ...rest.filter((w) => !/^(da|de|do|das|dos|e)$/i.test(w)).map((w) => `${[...w][0]}***`)].join(" ");
}

/* ---------- o texto ---------- */

export type YesNo = "YES" | "NO";
/** Quem aceitou e quando; null = ainda não aceitou (só na leitura antes de fechar) */
export type ContractSign = { name: string; at: Date } | null;
/**
 * Documentos só com números, ou já encobertos por maskDoc na leitura antes de fechar. `cnhExpires` é "AAAA-MM-DD".
 * `emergency` é o texto pronto ("Ana, (18) 90000-0001"); null em `emergency`, `insurance` e `inss` = não informou.
 */
export type ContractData = {
  number: number;
  terms: DealTerms;
  store: { name: string; document: string; address: string; city: string; uf: string; signerName: string; signerCpf: string };
  courier: {
    name: string; cpf: string; meiCnpj: string | null; city: string; uf: string; cnhExpires: string; items: Items;
    bike: { model: string; plate: string } | null; emergency: string | null; insurance: YesNo | null; inss: YesNo | null;
  };
  storeSign: ContractSign;
  courierSign: ContractSign;
};

/** Texto que veio de pessoa: numa linha só (uma quebra criaria "cláusula") e sem a pontuação do fim */
const tidy = (value: string) => value.replace(/\s+/g, " ").trim().replace(/[\s.,;]+$/, "");
/** O mesmo, e nunca vazio */
function said(value: string, what: string): string {
  const s = tidy(value);
  if (!s) throw new Error(`Contrato sem ${what}.`);
  return s;
}

/** CPF encoberto também tem 14 letras: quem diz que é CNPJ é a barra */
const docText = (d: string) => `${/^\d{14}$/.test(d) || d.includes("/") ? "CNPJ" : "CPF"} ${formatDocument(said(d, "documento"))}`;

const ZONE_TEXT: Record<StoreZone, string> = { "America/Sao_Paulo": "horário de Brasília", "America/Campo_Grande": "horário de Mato Grosso do Sul" };

function signText(s: ContractSign, tz: StoreZone) {
  if (!s) return "ainda não aceitou";
  const [h, m] = new Date(s.at.getTime() - ZONE_UTC_HOURS[tz] * 3_600_000).toISOString().slice(11, 16).split(":");
  return `${said(s.name, "nome de quem aceitou")}, ${dayText(localDayKey(s.at, tz))}, às ${h}h${m}, ${ZONE_TEXT[tz]}`;
}

/** Na moto da loja quem declara é a loja: "tem" em vez de "declarado" */
const storeSays: Record<ItemState, string> = { ...STATE_LABEL, CHECKED: "tem", DECLARED: "tem" };

export function buildContract(d: ContractData): { text: string; hash: string } {
  const t = parseDealTerms(d.terms);
  const { store: s, courier: c } = d;
  const sum = termsSummary(t);
  const byDelivery = t.pay !== "DAILY";
  const own = t.bike === "COURIER";
  if (!isDayKey(c.cnhExpires)) throw new Error("Contrato sem a validade da CNH.");
  if (own && !c.bike) throw new Error("Contrato sem a moto do motoboy.");
  const money = (cents: number | null) => reais(cents!);

  const pay = [
    t.pay === "DELIVERY" && `${money(t.perCents)} por entrega feita.`,
    t.pay === "DAILY" && `${money(t.dailyCents)} por dia combinado, mesmo com poucas entregas.`,
    t.pay === "BOTH" && `${money(t.dailyCents)} por dia, mais ${money(t.perCents)} por entrega feita.`,
    byDelivery && t.farCents && `${money(t.farCents)} por entrega fora da cidade, no lugar do valor normal.`,
    byDelivery && t.minCents && `Se a conta do dia der menos que ${money(t.minCents)}, a loja completa até esse valor.`,
    own && t.fuelCents && `Mais ${money(t.fuelCents)} por dia de ajuda de gasolina.`,
    "Entrega que não deu certo sem culpa do motoboy conta como feita. Extras, só com acordo dos dois, anotados no acerto.",
    `A loja paga direto ao motoboy, ${PAY_WHEN_TEXT[t.payWhen]}, por Pix ou dinheiro. A gorjeta é dele.`,
    "Se a lei mandar descontar o INSS, a loja mostra o valor bruto, o desconto e o líquido, recolhe e entrega o comprovante.",
    "Atraso: multa de 2% e juros de 1% ao mês.",
  ];
  const bike = own
    ? `${said(c.bike!.model, "modelo da moto")}, placa ${said(c.bike!.plate, "placa da moto")}. Documento, manutenção, multas e seguro são dele. Gasolina: ${sum.fuel}. Placa vermelha: ${STATE_LABEL[itemState(c.items, "redPlate")]}. Vistoria: ${STATE_LABEL[itemState(c.items, "inspection")]}.`
    : `A loja empresta de graça a moto ${said(t.storeBike!.model, "modelo da moto")}, placa ${said(t.storeBike!.plate, "placa da moto")}, só para estas entregas. Ela deve estar segura, com documento em dia e regular para motofrete. A loja declarou: documento em dia: ${{ YES: "sim", NO: "não", UNKNOWN: "não informou" }[t.storeBike!.docOk]}; placa vermelha: ${storeSays[t.storeBike!.redPlate]}; vistoria: ${storeSays[t.storeBike!.inspection]}. Os dois anotam quilometragem, gasolina e danos na saída e na volta. A loja paga a gasolina das entregas, a manutenção e o desgaste normal. O motoboy não empresta, não usa para outra coisa e devolve no fim de cada dia. Multa por jeito de dirigir é do motoboy, que a loja indica no prazo; por documento ou estado da moto, é da loja. Seguro: ${{ YES: "tem", NO: "não tem", UNKNOWN: "não sabe" }[t.storeBike!.insurance]}.`;
  const cancel = [
    "Com 24 horas ou mais, ou até 15 minutos depois de fechar se o motoboy ainda não chegou, ninguém paga nada.",
    "Fora disso, avise o quanto antes. Doença, acidente, defeito e chuva forte não geram cobrança.",
    "Quem não foi não recebe pelo que não fez.",
    t.lateCents && `Se a loja desmarcar com menos de 3 horas, ou não houver serviço quando o motoboy chegar, paga ${money(t.lateCents)}.`,
    "Recusar proposta não muda a posição de ninguém no Vitraa.",
  ];
  // o que foi combinado além do preço, para ninguém precisar lembrar de cabeça. A observação vai entre aspas: é a loja falando
  const note = tidy(t.note).replace(/["“”]/g, "'");
  const extras = [
    t.needsBag ? "O motoboy traz a própria bolsa térmica." : "O motoboy não precisa trazer bolsa térmica.",
    t.snack && "A loja oferece lanche em cada dia combinado.",
    note && `Combinado a mais: "${note}".`,
  ];
  const has = (v: YesNo | null, yes: string, no: string) => (v === "YES" ? yes : v === "NO" ? no : "não informou");
  const mei = c.meiCnpj ? ` MEI: ${docText(c.meiCnpj)},` : "";

  /** cada cláusula: título, abertura (na mesma linha do título) e linhas; `letters` numera com a), b)… sem buraco */
  const lines = (list: (string | false | null | 0)[], letters = false) => list.filter(Boolean).map((l, i) => (letters ? `${"abcdefgh"[i]}) ${l}` : l));
  const clauses: [title: string, opening: string, rest?: unknown[]][] = [
    [
      "Quem está combinando.",
      `LOJA: ${said(s.name, "nome da loja")}, ${docText(s.document)}, ${said(s.address, "endereço da loja")}, ${said(s.city, "cidade da loja")}/${said(s.uf, "estado da loja")}, por ${said(s.signerName, "nome de quem assina pela loja")}, CPF ${formatDocument(said(s.signerCpf, "CPF de quem assina pela loja"))}, que declara poder contratar por ela. MOTOBOY: ${said(c.name, "nome do motoboy")}, CPF ${formatDocument(said(c.cpf, "CPF do motoboy"))},${mei} morador de ${said(c.city, "cidade do motoboy")}/${said(c.uf, "estado do motoboy")}.`,
    ],
    ["O serviço.", `Retirar pedidos na loja e entregar aos clientes em ${said(t.area, "área de entrega")}. Outra tarefa precisa de outro combinado.`, lines(extras)],
    [
      "Trabalho por conta própria.",
      "",
      lines(
        [
          "O motoboy é autônomo. Aceita só o que quiser e pode recusar propostas e entregas, sem castigo.",
          "Pode trabalhar para outras lojas, inclusive concorrentes.",
          "Escolhe o caminho e o jeito de entregar, respeitando o trânsito, o endereço e o cuidado com o produto.",
          "O horário é a janela em que haverá entregas. Não é jornada.",
          `Pode mandar outro motoboy no lugar, avisando antes, se o outro cumprir as mesmas exigências. A loja e o outro fazem um combinado com os mesmos termos.${own ? "" : " Moto da loja: o outro só usa a moto com autorização escrita da loja."}`,
          "Vale só para os dias combinados. Ninguém é obrigado a chamar ou aceitar de novo.",
          "Se, na prática, o trabalho virar emprego, valem as leis trabalhistas. Este contrato não tira direitos de ninguém.",
        ],
        true,
      ),
    ],
    ["Pagamento.", "", lines(pay)],
    [
      "Segurança primeiro.",
      "",
      lines(
        [
          "Não há prêmio por número de entregas, disputa entre motoboys nem desconto por atraso.",
          "A loja não pede pressa que obrigue a correr ou furar sinal.",
          "O motoboy pode parar por chuva forte, risco de assalto, defeito na moto ou problema de saúde, sem multa.",
          "Usa capacete e colete refletivo, não bebe e não mexe no celular pilotando.",
          "Não leva gasolina, inflamável, produto ilegal nem peso acima do limite da moto.",
        ],
        true,
      ),
    ],
    [
      "O motoboy declara",
      `ter 21 anos ou mais e CNH categoria A há pelo menos 2 anos, válida até ${dayText(c.cnhExpires)} e com EAR. Curso de motofrete: ${STATE_LABEL[itemState(c.items, "course")]}. Se a CNH vencer ou for suspensa, avisa a loja e para.`,
    ],
    ["A moto.", bike],
    ["Produtos.", "A loja entrega o pedido embalado e com endereço certo. O motoboy confere o volume, cuida até entregar e avisa se notar problema."],
    [
      "Dinheiro e maquininha.",
      "",
      lines([
        t.cash ? `Leva até ${money(t.cashMaxCents)} por saída, com troco contado pelos dois, e presta contas no fim do dia.` : "O motoboy não recebe dinheiro dos clientes.",
        t.cardMachine && "A maquininha é da loja, conferida na saída e na volta.",
        "O pagamento do cliente vai sempre para a loja, nunca para a chave Pix do motoboy. Em assalto, ele não reage, avisa a loja e registra boletim. Não paga o valor roubado, a não ser que se prove que participou.",
      ]),
    ],
    [
      "Danos.",
      "Cada um responde pelo prejuízo que causar por culpa sua. Desgaste normal e erro da loja não são cobrados do motoboy. A loja não desconta por conta própria: mostra o que houve, ouve o motoboy e só desconta se ele concordar por escrito naquele caso. Os direitos do cliente e de outras pessoas continuam.",
    ],
    [
      "Acidente.",
      `Primeiro o socorro: SAMU 192. Depois, avisar a loja e o contato de emergência: ${c.emergency ? said(c.emergency, "contato de emergência") : "não informou"}. A loja paga o que já foi feito e ajuda com informações. Seguro de acidentes: ${has(c.insurance, "tem", "não tem")}. INSS: ${has(c.inss, "contribui", "não contribui")}.`,
    ],
    ["Desmarcar.", "", lines(cancel, true)],
    [
      "Dados dos clientes.",
      "Nome, endereço e telefone servem só para entregar. O motoboy não guarda, não repassa e não chama o cliente depois. Se perder o celular, avisa a loja no mesmo dia. A loja cuida igual dos dados dele.",
    ],
    ["Respeito.", "Ofensa, ameaça, assédio ou discriminação de qualquer lado permite encerrar na hora, com pagamento do que foi feito."],
    ["Duração.", "Vale para os dias do resumo. Um dia pode ser desmarcado sem desmarcar os outros."],
    [
      "O Vitraa",
      "só aproximou as partes e guardou este registro. Não é parte, empregador nem fiador, não define preço e não recebe dinheiro. Pagamento, impostos, INSS, seguro e papéis são entre a loja e o motoboy. Não responde por acidente, multa, dano à moto, ao pedido ou a outras pessoas, nem por falta de pagamento entre eles. A conferência de documentos vale para o dia em que foi feita. O Vitraa responde pelo que ele mesmo fizer, e esta cláusula não tira direitos de ninguém.",
    ],
    [
      "Aceite pelo celular.",
      "Os dois concordam em aceitar pelo app, cada um na sua conta confirmada, e reconhecem esse registro como prova. Mudança só com novo aceite dos dois.",
    ],
    ["Se der problema.", "Conversem e guardem as mensagens. Cada um pode procurar o Juizado Especial, o Procon ou a Justiça do Trabalho, conforme o caso."],
  ];

  const text = [
    `Contrato de prestação de serviço de entrega\nModelo ${MODEL_VERSION} · Nº ${d.number}`,
    `Resumo. Quando: ${whenText(t.days, t.tz, true)}. Pagamento: ${sum.pay}. Moto: ${sum.bike}. Gasolina: ${sum.fuel}. O resumo ajuda a ler; vale o contrato inteiro.`,
    ...clauses.map(([title, opening, rest = []], i) => [`${i + 1}. ${title}${opening && ` ${opening}`}`, ...rest].join("\n")),
    `Aceite da loja: ${signText(d.storeSign, t.tz)}. Aceite do motoboy: ${signText(d.courierSign, t.tz)}.`,
  ].join("\n\n");
  return { text, hash: sha256(text) };
}

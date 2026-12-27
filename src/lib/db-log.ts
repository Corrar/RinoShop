/**
 * Mensagem de erro do Prisma sem os dados de quem estava sendo gravado.
 *
 * Por que: quando o banco recusa uma linha, a mensagem traz a linha inteira ("Failing row contains (…)"), e o erro de
 * campo inválido repete o que foi mandado gravar. Isso iria para o log e para o registro de erros.
 *
 * Rede de motoboys (nome completo, WhatsApp, documentos): só passa o que está numa lista curta (código, nome da regra,
 * campo). Resto do app: a mensagem inteira, menos o pedaço que o banco preenche com os valores.
 */

/** tabela da rede, na operação ou no texto. `courierId` do pedido é o entregador da loja, e não conta */
const COURIER = /\b[Cc]ourier(?!Id\b)[A-Z]/;

/** frases que dizem o que houve e nunca trazem valores */
const PLAIN = /Can't reach database server|Timed out fetching a new connection|Server has closed the connection|Transaction already closed|write conflict|deadlock detected|No record was found/i;

const courierError = (message: string): string => {
  // campo inválido: a frase final diz qual; o que vem antes é o que foi mandado gravar
  const field = [...message.matchAll(/^(?:Unknown a|A)rgument `(\w{1,60})`/gm)].at(-1)?.[1];
  if (field) return `campo ${field}`;
  const code = /\bcode: \\?["`](\w{5})\b/i.exec(message)?.[1];
  const rule = /\bconstraint[^"`]{0,40}["`](\w{1,80})/i.exec(message)?.[1];
  return [code, rule, PLAIN.exec(message)?.[0]].filter(Boolean).join(" ") || "erro sem detalhe";
};

/** `target`: a operação do Prisma, ex.: "courierDeal.create" */
export function withoutValues(message: string, target = ""): string {
  if (COURIER.test(target) || COURIER.test(message)) return `${target}: ${courierError(message)}`;
  return message
    .replace(/(Failing row contains \()[\s\S]*/, "$1…)")
    .replace(/(Key \([^=]*\)=\()[\s\S]*/, "$1…)")
    .replace(/(invalid input (?:syntax|value) for [^:]{1,80}|field value out of range): [\s\S]*/, "$1: …")
    .replace(/value \\?"[\s\S]*" is out of range/, 'value "…" is out of range');
}

/** Tira os valores do próprio erro: quem recebe pode imprimir ou guardar. Código, nome e pilha continuam */
export function hideValues(e: unknown, target: string): void {
  if (!(e instanceof Error)) return;
  const text = withoutValues(e.message, target);
  if (text === e.message) return;
  const frames = e.stack?.slice(e.stack.search(/\n\s+at /)) ?? "";
  e.message = text;
  e.stack = `${e.name}: ${text}${frames}`;
}

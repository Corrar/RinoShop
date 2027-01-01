/** Parâmetros que nunca vão para as métricas de visita: o segredo e o código do pedido, o destino do login (que os carrega), o código do QR de avaliação da loja e o da ficha */
const PRIVATE_PARAMS = ["t", "next", "c", "pedido", "paciente"];

/** Páginas que nem são medidas: a visita já diria que alguém é paciente. Área de pacientes e de clientes, relatório e ficha */
export const isPrivatePath = (path: string): boolean => /^\/(painel\/(pacientes|clientes)|relatorio|ficha)(\/|$)/.test(path);

/** Caminho sem o segredo que vem nele: o link de criar a senha, o convite da equipe e o código do cartaz de avaliação */
export function scrubPath(path: string): string {
  return path
    .replace(/^(\/redefinir-senha\/).+/, "$1link")
    .replace(/^(\/equipe\/entrar\/).+/, "$1convite")
    .replace(/^(\/a\/).+/, "$1codigo");
}

/** O que vai no envio da medição. null = página que não é medida, mesmo com o script já carregado por outra */
export function measured<T extends { url: string }>(event: T): T | null {
  try {
    if (isPrivatePath(new URL(event.url).pathname)) return null;
  } catch {
    // endereço que não abre: segue para o scrubUrl, que devolve como veio
  }
  return { ...event, url: scrubUrl(event.url) };
}

/** URL sem os parâmetros privados nem o segredo do caminho (para o beforeSend do Analytics e do Speed Insights) */
export function scrubUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return raw;
  }
  url.pathname = scrubPath(url.pathname);
  for (const p of PRIVATE_PARAMS) url.searchParams.delete(p);
  return url.toString();
}

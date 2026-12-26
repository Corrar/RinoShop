/** Parâmetros que nunca vão para as métricas de visita: o código do pedido, o destino do login (que o carrega) e o código do QR de avaliação da loja */
const PRIVATE_PARAMS = ["t", "next", "c"];

/** Caminho sem o segredo que vem nele: o link de criar a senha, o convite da equipe e o código do cartaz de avaliação */
export function scrubPath(path: string): string {
  return path
    .replace(/^(\/redefinir-senha\/).+/, "$1link")
    .replace(/^(\/equipe\/entrar\/).+/, "$1convite")
    .replace(/^(\/a\/).+/, "$1codigo");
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

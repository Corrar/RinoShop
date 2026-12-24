/** Parâmetros que nunca vão para as métricas de visita: o código do pedido, o destino do login (que o carrega) e o código do QR de avaliação da loja */
const PRIVATE_PARAMS = ["t", "next", "c"];

/** URL sem os parâmetros privados (para o beforeSend do Analytics e do Speed Insights) */
export function scrubUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return raw;
  }
  // o convite da equipe leva o segredo no caminho
  url.pathname = url.pathname.replace(/^(\/equipe\/entrar\/).+/, "$1convite");
  // e o cartaz de avaliação leva o código da loja
  url.pathname = url.pathname.replace(/^(\/a\/).+/, "$1codigo");
  for (const p of PRIVATE_PARAMS) url.searchParams.delete(p);
  return url.toString();
}

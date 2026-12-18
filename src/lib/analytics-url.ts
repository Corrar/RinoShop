/** Parâmetros que nunca vão para as métricas de visita: o código do pedido e o destino do login (que o carrega) */
const PRIVATE_PARAMS = ["t", "next"];

/** URL sem os parâmetros privados (para o beforeSend do Analytics e do Speed Insights) */
export function scrubUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return raw;
  }
  for (const p of PRIVATE_PARAMS) url.searchParams.delete(p);
  return url.toString();
}

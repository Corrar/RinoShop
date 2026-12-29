/**
 * Ajusta a URL do Postgres para rodar em função serverless com Neon.
 *
 * Por que: o Caixa (/admin) faz ~18 consultas de uma vez. Com o padrão do Prisma na Vercel
 * (5 conexões, 10 s de fila, 5 s para conectar), quando o Neon estava acordando as consultas
 * da fila desistiam ("Timed out fetching a new connection", P2024) ou nem conectavam
 * ("Can't reach database server", P1001).
 *
 * Só completa o que falta: um parâmetro que já está na URL (variável de ambiente) vale.
 */
export const DB_URL_DEFAULTS = {
  /** segundos para abrir a conexão: o Neon dormindo leva alguns segundos para acordar */
  connect_timeout: "15",
  /** segundos que uma consulta espera na fila por uma conexão livre */
  pool_timeout: "30",
  /**
   * segundos que uma conexão pode ficar parada antes de ser trocada por outra (o padrão do Prisma é 300).
   * Parada, ela pode morrer sem aviso (o banco dormiu, a instância congelou), e quem a pega espera até o fim da fila.
   * Medido com 20 s parado: com 30 a página ainda trava 30 s; com 15 responde na hora.
   */
  max_idle_connection_lifetime: "15",
} as const;

/** conexões por instância quando a URL é o pooler do Neon (PgBouncer aguenta bem mais) */
export const POOLER_CONNECTION_LIMIT = "10";

export function tunedDatabaseUrl(raw: string | undefined): string | undefined {
  if (!raw) return raw;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return raw;
  }
  if (url.protocol !== "postgresql:" && url.protocol !== "postgres:") return raw;
  const fill = (key: string, value: string) => {
    if (!url.searchParams.has(key)) url.searchParams.set(key, value);
  };
  for (const [key, value] of Object.entries(DB_URL_DEFAULTS)) fill(key, value);
  if (url.hostname.includes("-pooler.")) fill("connection_limit", POOLER_CONNECTION_LIMIT);
  return url.toString();
}

/**
 * Uma segunda chance para leituras quando o banco engasga.
 *
 * Por que: o Neon dorme sem uso e leva alguns segundos para acordar. Nessa hora uma consulta
 * pode falhar por não conseguir conexão ("Can't reach database server", P1001) ou por esperar
 * demais na fila (P2024), e a página inteira vira erro. Na segunda tentativa o banco já está de pé.
 *
 * Só leituras: repetir uma escrita poderia gravar duas vezes. Uma repetição só, para o pior
 * caso não dobrar o tempo de espera mais de uma vez. A exceção é a conexão que o banco fechou
 * (P1017): ele fecha todas juntas, a repetição pode pegar outra já caída, e essa falha é na hora.
 */
export const READ_OPERATIONS = new Set([
  "findUnique",
  "findUniqueOrThrow",
  "findFirst",
  "findFirstOrThrow",
  "findMany",
  "count",
  "aggregate",
  "groupBy",
]);

/** falhas de conexão/fila (passageiras); erro de consulta ou de dado não entra */
export const TRANSIENT_CODES = new Set(["P1001", "P1002", "P1008", "P1017", "P2024"]);

const CLOSED_RETRIES = 3;
const isClosed = (error: unknown) => (error as { code?: unknown } | null)?.code === "P1017";

export function isTransientDbError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: unknown; errorCode?: unknown; name?: unknown; message?: unknown };
  const code = typeof e.code === "string" ? e.code : typeof e.errorCode === "string" ? e.errorCode : "";
  if (TRANSIENT_CODES.has(code)) return true;
  // na primeira conexão o Prisma lança um erro de inicialização que às vezes vem sem código
  return e.name === "PrismaClientInitializationError" && typeof e.message === "string" && /can't reach database server|timed out/i.test(e.message);
}

export async function retryTransient<T>(
  run: () => Promise<T>,
  { retries = 1, delayMs = 500, onRetry }: { retries?: number; delayMs?: number; onRetry?: (error: unknown) => void } = {},
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      if (attempt >= (isClosed(error) ? Math.max(retries, CLOSED_RETRIES) : retries) || !isTransientDbError(error)) throw error;
      onRetry?.(error);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

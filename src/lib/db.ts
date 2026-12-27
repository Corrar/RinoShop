import { Prisma, PrismaClient } from "@prisma/client";
import { hideValues, withoutValues } from "./db-log";
import { tunedDatabaseUrl } from "./db-url";
import { READ_OPERATIONS, retryTransient } from "./db-retry";

function createClient() {
  const client = new PrismaClient<Prisma.PrismaClientOptions, "error">({
    // fila maior e mais paciência com o Neon acordando (ver db-url.ts)
    datasourceUrl: tunedDatabaseUrl(process.env.DATABASE_URL),
    log: [{ emit: "event", level: "error" }, ...(process.env.NODE_ENV === "development" ? [{ emit: "stdout", level: "warn" } as const] : [])],
  });
  // o mesmo que o Prisma imprimiria, sem os valores da linha recusada (ver db-log.ts)
  client.$on("error", (e) => console.error(`prisma:error ${withoutValues(e.message, e.target)}`));
  return client.$extends({
    name: "retry-transient-reads",
    query: {
      $allModels: {
        // leituras tentam de novo uma vez se o banco estava acordando (ver db-retry.ts)
        async $allOperations({ model, operation, args, query }) {
          try {
            if (!READ_OPERATIONS.has(operation)) return await query(args);
            return await retryTransient(() => query(args), {
              onRetry: (e) =>
                console.warn(
                  JSON.stringify({ level: "warn", event: "db_retry", model, operation, code: (e as { code?: string }).code ?? null }),
                ),
            });
          } catch (e) {
            // quem recebe o erro também imprime ou guarda a mensagem (o Next, o registro de erros)
            hideValues(e, `${model[0].toLowerCase()}${model.slice(1)}.${operation}`);
            throw e;
          }
        },
      },
    },
  });
}

// A extensão só intercepta consultas (não cria métodos): o tipo público segue o do PrismaClient,
// que é o que o resto do código espera (ex.: passar db onde cabe um Prisma.TransactionClient).
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const db: PrismaClient = globalForPrisma.prisma ?? (createClient() as unknown as PrismaClient);

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;

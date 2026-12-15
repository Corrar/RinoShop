import { PrismaClient } from "@prisma/client";
import { tunedDatabaseUrl } from "./db-url";
import { READ_OPERATIONS, retryTransient } from "./db-retry";

function createClient() {
  return new PrismaClient({
    // fila maior e mais paciência com o Neon acordando (ver db-url.ts)
    datasourceUrl: tunedDatabaseUrl(process.env.DATABASE_URL),
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  }).$extends({
    name: "retry-transient-reads",
    query: {
      $allModels: {
        // leituras tentam de novo uma vez se o banco estava acordando (ver db-retry.ts)
        $allOperations({ model, operation, args, query }) {
          if (!READ_OPERATIONS.has(operation)) return query(args);
          return retryTransient(() => query(args), {
            onRetry: (e) =>
              console.warn(
                JSON.stringify({ level: "warn", event: "db_retry", model, operation, code: (e as { code?: string }).code ?? null }),
              ),
          });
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

import { describe, expect, it } from "vitest";
import { errorCall, errorHeadline, explainError } from "@/lib/error-explain";

const pool =
  "PrismaClientKnownRequestError: \nInvalid `prisma.transaction.aggregate()` invocation:\n\n\nTimed out fetching a new connection from the connection pool. More info: http://pris.ly/d/connection-pool (Current connection pool timeout: 10, connection limit: 5)";
const down =
  "PrismaClientKnownRequestError: \nInvalid `prisma.store.findMany()` invocation:\n\n\nCan't reach database server at `ep-x-pooler.neon.tech:5432`";

describe("explainError", () => {
  it("reconhece fila de conexões cheia e banco fora do ar", () => {
    expect(explainError(pool).key).toBe("db-pool");
    expect(explainError(down).key).toBe("db-down");
  });
  it("conexão derrubada pelo banco tem causa própria", () => {
    expect(explainError("PrismaClientKnownRequestError: \nInvalid `prisma.quote.aggregate()` invocation:\n\n\nServer has closed the connection.").key).toBe("db-closed");
  });
  it("reconhece erros comuns do navegador", () => {
    expect(explainError("ChunkLoadError: Loading chunk 123 failed").key).toBe("chunk");
    expect(explainError("Minified React error #418; visit https://react.dev").key).toBe("hydration");
    expect(explainError("TypeError: Failed to fetch").key).toBe("network");
  });
  it("cai em erro inesperado quando não reconhece", () => {
    expect(explainError("TypeError: x is undefined").key).toBe("other");
  });
});

describe("errorCall / errorHeadline", () => {
  it("extrai a consulta do Prisma e a frase útil", () => {
    expect(errorCall(pool)).toBe("transaction.aggregate");
    expect(errorCall("TypeError: boom")).toBeNull();
    expect(errorHeadline(pool)).toMatch(/^Timed out fetching a new connection/);
    expect(errorHeadline("TypeError: boom\n  at x")).toBe("TypeError: boom");
  });
});

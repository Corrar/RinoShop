import { describe, expect, it, vi } from "vitest";
import { isTransientDbError, READ_OPERATIONS, retryTransient } from "@/lib/db-retry";

const err = (code: string, key: "code" | "errorCode" = "code") => Object.assign(new Error(code), { [key]: code });

describe("isTransientDbError", () => {
  it("reconhece falta de conexão e fila cheia", () => {
    expect(isTransientDbError(err("P1001"))).toBe(true);
    expect(isTransientDbError(err("P2024"))).toBe(true);
    expect(isTransientDbError(err("P1001", "errorCode"))).toBe(true); // erro de inicialização
    const init = Object.assign(new Error("Can't reach database server at `x:5432`"), { name: "PrismaClientInitializationError" });
    expect(isTransientDbError(init)).toBe(true); // mesma falha, sem código
  });
  it("não repete erro de dado ou de consulta", () => {
    expect(isTransientDbError(err("P2002"))).toBe(false); // único violado
    expect(isTransientDbError(err("P2025"))).toBe(false); // registro não existe
    expect(isTransientDbError(new Error("x"))).toBe(false);
    expect(isTransientDbError(null)).toBe(false);
  });
});

describe("retryTransient", () => {
  it("tenta de novo uma vez e devolve o resultado", async () => {
    const run = vi.fn().mockRejectedValueOnce(err("P1001")).mockResolvedValueOnce("ok");
    const onRetry = vi.fn();
    await expect(retryTransient(run, { delayMs: 1, onRetry })).resolves.toBe("ok");
    expect(run).toHaveBeenCalledTimes(2);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
  it("desiste depois da segunda falha", async () => {
    const run = vi.fn().mockRejectedValue(err("P2024"));
    await expect(retryTransient(run, { delayMs: 1 })).rejects.toThrow("P2024");
    expect(run).toHaveBeenCalledTimes(2);
  });
  it("banco derrubou todas as conexões: cada tentativa pega outra caída, e insiste até achar uma boa", async () => {
    const dead = err("P1017");
    const run = vi.fn().mockRejectedValueOnce(dead).mockRejectedValueOnce(dead).mockRejectedValueOnce(dead).mockResolvedValueOnce("ok");
    await expect(retryTransient(run, { delayMs: 1 })).resolves.toBe("ok");
    expect(run).toHaveBeenCalledTimes(4);
  });
  it("conexão que não para de cair também tem fim", async () => {
    const run = vi.fn().mockRejectedValue(err("P1017"));
    await expect(retryTransient(run, { delayMs: 1 })).rejects.toThrow("P1017");
    expect(run).toHaveBeenCalledTimes(4);
  });
  it("não repete erro que não é passageiro", async () => {
    const run = vi.fn().mockRejectedValue(err("P2002"));
    await expect(retryTransient(run, { delayMs: 1 })).rejects.toThrow("P2002");
    expect(run).toHaveBeenCalledTimes(1);
  });
  it("escrita não está na lista de leituras", () => {
    for (const op of ["create", "update", "upsert", "delete", "createMany", "updateMany", "deleteMany"]) expect(READ_OPERATIONS.has(op)).toBe(false);
  });
});

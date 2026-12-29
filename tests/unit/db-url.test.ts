import { describe, expect, it } from "vitest";
import { tunedDatabaseUrl } from "@/lib/db-url";

const params = (u?: string) => Object.fromEntries(new URL(u!).searchParams);

describe("tunedDatabaseUrl", () => {
  it("dá mais tempo para conectar e para esperar na fila", () => {
    const p = params(tunedDatabaseUrl("postgresql://u:p@localhost:5432/app"));
    expect(p.connect_timeout).toBe("15");
    expect(p.pool_timeout).toBe("30");
    expect(p.connection_limit).toBeUndefined();
  });

  it("troca a conexão parada antes de usar de novo, sem mexer no valor que já veio", () => {
    expect(params(tunedDatabaseUrl("postgresql://u:p@localhost:5432/app")).max_idle_connection_lifetime).toBe("15");
    expect(params(tunedDatabaseUrl("postgresql://u:p@localhost:5432/app?max_idle_connection_lifetime=60")).max_idle_connection_lifetime).toBe("60");
  });

  it("aumenta as conexões só no pooler do Neon", () => {
    const p = params(tunedDatabaseUrl("postgresql://u:p@ep-x-pooler.c-1.us-east-1.aws.neon.tech/neondb?sslmode=require"));
    expect(p.connection_limit).toBe("10");
    expect(p.sslmode).toBe("require");
  });

  it("não troca o que já veio na variável de ambiente", () => {
    const p = params(tunedDatabaseUrl("postgresql://u:p@ep-x-pooler.neon.tech/db?connection_limit=3&pool_timeout=5"));
    expect(p.connection_limit).toBe("3");
    expect(p.pool_timeout).toBe("5");
    expect(p.connect_timeout).toBe("15");
  });

  it("mantém usuário e senha com caracteres especiais", () => {
    const out = tunedDatabaseUrl("postgresql://user:p%40ss%2Fw@host:5432/db")!;
    expect(out.startsWith("postgresql://user:p%40ss%2Fw@host:5432/db?")).toBe(true);
  });

  it("deixa como está o que não é URL de Postgres", () => {
    expect(tunedDatabaseUrl(undefined)).toBeUndefined();
    expect(tunedDatabaseUrl("")).toBe("");
    expect(tunedDatabaseUrl("file:./dev.db")).toBe("file:./dev.db");
    expect(tunedDatabaseUrl("não é url")).toBe("não é url");
  });
});

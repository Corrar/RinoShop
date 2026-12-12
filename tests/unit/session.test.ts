import { beforeAll, describe, expect, it } from "vitest";
import { authSecretProblem, signSession, verifySession } from "@/lib/session";
import { hashOrderToken, tokenMatches } from "@/lib/orders";

beforeAll(() => {
  process.env.AUTH_SECRET = "segredo-de-teste-com-mais-de-32-caracteres-ok";
});

describe("sessão", () => {
  it("assina e lê de volta o papel do usuário", async () => {
    const token = await signSession({ uid: "u1", role: "MERCHANT", name: "Loja", sv: 2 });
    expect(await verifySession(token)).toMatchObject({ uid: "u1", role: "MERCHANT", sv: 2 });
  });

  it("recusa token adulterado (ex.: trocar o papel para ADMIN)", async () => {
    const token = await signSession({ uid: "u1", role: "CUSTOMER", name: "Ana" });
    const [h, p, s] = token.split(".");
    const payload = JSON.parse(Buffer.from(p, "base64url").toString());
    const forged = Buffer.from(JSON.stringify({ ...payload, role: "ADMIN" })).toString("base64url");
    expect(await verifySession(`${h}.${forged}.${s}`)).toBeNull();
    expect(await verifySession("lixo")).toBeNull();
    expect(await verifySession(undefined)).toBeNull();
  });

  it("AUTH_SECRET ausente ou curto é problema", () => {
    expect(authSecretProblem("")).toBeTruthy();
    expect(authSecretProblem("curto")).toBeTruthy();
    expect(authSecretProblem("x".repeat(40))).toBeNull();
  });
});

describe("token do link do pedido", () => {
  it("confere o token do link contra o hash salvo", () => {
    const saved = hashOrderToken("abc123");
    expect(saved).toMatch(/^[0-9a-f]{64}$/);
    expect(tokenMatches(saved, "abc123")).toBe(true);
    expect(tokenMatches(saved, "abc124")).toBe(false);
    expect(tokenMatches(saved, saved)).toBe(false); // o hash vazado não abre o pedido
    expect(tokenMatches(null, "abc")).toBe(false);
    expect(tokenMatches(saved, undefined)).toBe(false);
  });
});

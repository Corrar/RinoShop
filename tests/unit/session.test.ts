import { beforeAll, describe, expect, it } from "vitest";
import { authSecretProblem, signSession, verifySession } from "@/lib/session";
import { tokenMatches } from "@/lib/orders";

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
  it("só confere o token exato", () => {
    expect(tokenMatches("abc123", "abc123")).toBe(true);
    expect(tokenMatches("abc123", "abc124")).toBe(false);
    expect(tokenMatches("abc123", "abc12")).toBe(false);
    expect(tokenMatches(null, "abc")).toBe(false);
    expect(tokenMatches("abc", undefined)).toBe(false);
  });
});

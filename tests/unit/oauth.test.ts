/**
 * Entrar com Google/Apple sem rede: o provedor é simulado (chaves geradas aqui,
 * fetch trocado). Confere PKCE, cookie assinado, assinatura/emissor/público/nonce
 * do token de identidade e o segredo da Apple (JWT ES256).
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { SignJWT, exportJWK, exportPKCS8, generateKeyPair, jwtVerify, type JWK } from "jose";
import { createHash } from "node:crypto";

type OAuth = typeof import("@/lib/oauth");
let oauth: OAuth;
let googleKey: CryptoKey;
let appleKey: CryptoKey;
let appleP8Public: CryptoKey;
const jwks: Record<string, JWK[]> = {};

beforeAll(async () => {
  process.env.AUTH_SECRET = "x".repeat(48);
  process.env.GOOGLE_CLIENT_ID = "google-client.apps.googleusercontent.com";
  process.env.GOOGLE_CLIENT_SECRET = "google-secret";
  process.env.APPLE_CLIENT_ID = "br.com.vitraa.web";
  process.env.APPLE_TEAM_ID = "TEAM123456";
  process.env.APPLE_KEY_ID = "KEY1234567";
  const p8 = await generateKeyPair("ES256", { extractable: true });
  appleP8Public = p8.publicKey;
  process.env.APPLE_PRIVATE_KEY = (await exportPKCS8(p8.privateKey)).replace(/\n/g, "\\n"); // como fica numa variável de uma linha

  const g = await generateKeyPair("RS256", { extractable: true });
  const a = await generateKeyPair("RS256", { extractable: true });
  googleKey = g.privateKey;
  appleKey = a.privateKey;
  jwks.google = [{ ...(await exportJWK(g.publicKey)), kid: "g1", alg: "RS256", use: "sig" }];
  jwks.apple = [{ ...(await exportJWK(a.publicKey)), kid: "a1", alg: "RS256", use: "sig" }];
  oauth = await import("@/lib/oauth");
});

afterEach(() => vi.unstubAllGlobals());

const idToken = (key: CryptoKey, kid: string, claims: Record<string, unknown>, opts: { iss: string; aud: string }) =>
  new SignJWT(claims).setProtectedHeader({ alg: "RS256", kid }).setIssuer(opts.iss).setAudience(opts.aud).setIssuedAt().setExpirationTime("5m").sign(key);

/** fetch falso: chaves públicas e endpoint de token do provedor */
function fakeProvider(tokenResponse: () => Promise<Record<string, unknown>>, seen: { body?: URLSearchParams } = {}) {
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
    if (url.includes("googleapis.com/oauth2/v3/certs")) return json({ keys: jwks.google });
    if (url.includes("appleid.apple.com/auth/keys")) return json({ keys: jwks.apple });
    if (url.includes("oauth2.googleapis.com/token") || url.includes("appleid.apple.com/auth/token")) {
      seen.body = new URLSearchParams(String(init?.body ?? ""));
      return json(await tokenResponse());
    }
    return json({ error: "unexpected" }, 404);
  });
}

describe("configuração", () => {
  it("só liga o provedor com todas as chaves", () => {
    expect(oauth.providerEnabled("google")).toBe(true);
    expect(oauth.providerEnabled("apple")).toBe(true);
    const saved = process.env.GOOGLE_CLIENT_SECRET;
    process.env.GOOGLE_CLIENT_SECRET = "";
    expect(oauth.providerEnabled("google")).toBe(false);
    process.env.GOOGLE_CLIENT_SECRET = saved;
  });
});

describe("início do login", () => {
  it("manda PKCE S256, state e nonce, e o cookie guarda o verificador", async () => {
    const { url, cookie } = await oauth.startFlow("google", "/perfil");
    const u = new URL(url);
    expect(u.origin + u.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    const flow = await oauth.readFlow(cookie, "google");
    expect(flow?.next).toBe("/perfil");
    expect(u.searchParams.get("state")).toBe(flow?.state);
    expect(u.searchParams.get("nonce")).toBe(flow?.nonce);
    const challenge = createHash("sha256").update(flow!.verifier).digest("base64url");
    expect(u.searchParams.get("code_challenge")).toBe(challenge);
    expect(u.searchParams.get("redirect_uri")).toMatch(/\/api\/auth\/google\/callback$/);
  });

  it("Apple volta por POST pedindo nome e e-mail", async () => {
    const u = new URL((await oauth.startFlow("apple", null)).url);
    expect(u.searchParams.get("response_mode")).toBe("form_post");
    expect(u.searchParams.get("scope")).toBe("name email");
  });

  it("cookie de outro provedor ou adulterado não vale", async () => {
    const { cookie } = await oauth.startFlow("google", null);
    expect(await oauth.readFlow(cookie, "apple")).toBeNull();
    expect(await oauth.readFlow(cookie.slice(0, -3) + "abc", "google")).toBeNull();
    expect(await oauth.readFlow(undefined, "google")).toBeNull();
  });
});

describe("volta do Google", () => {
  it("troca o código e confere o token", async () => {
    const { cookie } = await oauth.startFlow("google", null);
    const flow = (await oauth.readFlow(cookie, "google"))!;
    const seen: { body?: URLSearchParams } = {};
    fakeProvider(async () => ({
      id_token: await idToken(googleKey, "g1", { sub: "g-123", email: "Maria@Gmail.com", email_verified: true, name: "Maria Silva", nonce: flow.nonce }, { iss: "https://accounts.google.com", aud: process.env.GOOGLE_CLIENT_ID! }),
    }), seen);
    const p = await oauth.finishFlow(flow, "code-1");
    expect(p).toMatchObject({ provider: "google", subject: "g-123", email: "maria@gmail.com", emailVerified: true, name: "Maria Silva", refreshToken: null });
    expect(seen.body?.get("code_verifier")).toBe(flow.verifier);
    expect(seen.body?.get("client_secret")).toBe("google-secret");
  });

  it("recusa nonce diferente", async () => {
    const flow = (await oauth.readFlow((await oauth.startFlow("google", null)).cookie, "google"))!;
    fakeProvider(async () => ({
      id_token: await idToken(googleKey, "g1", { sub: "g-1", nonce: "outro" }, { iss: "https://accounts.google.com", aud: process.env.GOOGLE_CLIENT_ID! }),
    }));
    await expect(oauth.finishFlow(flow, "c")).rejects.toThrow(/nonce/);
  });

  it("recusa token feito para outro app", async () => {
    const flow = (await oauth.readFlow((await oauth.startFlow("google", null)).cookie, "google"))!;
    fakeProvider(async () => ({
      id_token: await idToken(googleKey, "g1", { sub: "g-1", nonce: flow.nonce }, { iss: "https://accounts.google.com", aud: "outro-app" }),
    }));
    await expect(oauth.finishFlow(flow, "c")).rejects.toThrow();
  });

  it("recusa token assinado por outra chave", async () => {
    const flow = (await oauth.readFlow((await oauth.startFlow("google", null)).cookie, "google"))!;
    const intruder = (await generateKeyPair("RS256")).privateKey;
    fakeProvider(async () => ({
      id_token: await idToken(intruder, "g1", { sub: "g-1", nonce: flow.nonce }, { iss: "https://accounts.google.com", aud: process.env.GOOGLE_CLIENT_ID! }),
    }));
    await expect(oauth.finishFlow(flow, "c")).rejects.toThrow();
  });
});

describe("volta da Apple", () => {
  it("assina o segredo ES256, lê o nome do primeiro login e guarda o refresh token", async () => {
    const flow = (await oauth.readFlow((await oauth.startFlow("apple", null)).cookie, "apple"))!;
    const seen: { body?: URLSearchParams } = {};
    fakeProvider(async () => ({
      refresh_token: "r-apple",
      id_token: await idToken(appleKey, "a1", { sub: "001.abc", email: "x@privaterelay.appleid.com", email_verified: "true", nonce: flow.nonce }, { iss: "https://appleid.apple.com", aud: process.env.APPLE_CLIENT_ID! }),
    }), seen);
    const p = await oauth.finishFlow(flow, "code-a", JSON.stringify({ name: { firstName: "João", lastName: "Souza" } }));
    expect(p).toMatchObject({ provider: "apple", subject: "001.abc", emailVerified: true, name: "João Souza", refreshToken: "r-apple" });

    const secret = seen.body!.get("client_secret")!;
    const { payload, protectedHeader } = await jwtVerify(secret, appleP8Public, { audience: "https://appleid.apple.com" });
    expect(protectedHeader).toMatchObject({ alg: "ES256", kid: "KEY1234567" });
    expect(payload).toMatchObject({ iss: "TEAM123456", sub: "br.com.vitraa.web" });
  });
});

describe("refresh token guardado", () => {
  it("cifra e decifra; adulterado não abre", () => {
    const sealed = oauth.sealToken("segredo-123");
    expect(sealed).not.toContain("segredo");
    expect(oauth.openToken(sealed)).toBe("segredo-123");
    const parts = sealed.split(".");
    parts[3] = Buffer.from("xx").toString("base64url");
    expect(oauth.openToken(parts.join("."))).toBeNull();
  });
});

describe("avisos da Apple (servidor a servidor)", () => {
  const sign = async (claims: Record<string, unknown>, aud = process.env.APPLE_CLIENT_ID!) =>
    idToken(appleKey, "a1", claims, { iss: "https://appleid.apple.com", aud });

  it("lê o evento assinado pela Apple (events vem como texto JSON)", async () => {
    fakeProvider(async () => ({}));
    const jwt = await sign({ events: JSON.stringify({ type: "consent-revoked", sub: "a-9", event_time: 1 }) });
    expect(await oauth.verifyAppleEvent(jwt)).toEqual({ type: "consent-revoked", sub: "a-9" });
  });

  it("aceita events como objeto", async () => {
    fakeProvider(async () => ({}));
    const jwt = await sign({ events: { type: "account-delete", sub: "a-8" } });
    expect(await oauth.verifyAppleEvent(jwt)).toEqual({ type: "account-delete", sub: "a-8" });
  });

  it("recusa aviso feito para outro app ou sem assinatura válida", async () => {
    fakeProvider(async () => ({}));
    await expect(oauth.verifyAppleEvent(await sign({ events: { type: "consent-revoked", sub: "x" } }, "outro.app"))).rejects.toThrow();
    const forged = await new SignJWT({ events: { type: "consent-revoked", sub: "x" } })
      .setProtectedHeader({ alg: "RS256", kid: "a1" })
      .setIssuer("https://appleid.apple.com")
      .setAudience(process.env.APPLE_CLIENT_ID!)
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(googleKey);
    await expect(oauth.verifyAppleEvent(forged)).rejects.toThrow();
  });

  it("recusa evento sem tipo ou sem pessoa", async () => {
    fakeProvider(async () => ({}));
    await expect(oauth.verifyAppleEvent(await sign({ events: { type: "consent-revoked" } }))).rejects.toThrow(/evento/);
    await expect(oauth.verifyAppleEvent(await sign({}))).rejects.toThrow(/evento/);
  });
});

import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { SignJWT, createRemoteJWKSet, importPKCS8, jwtVerify } from "jose";
import { siteUrl } from "./site";

/* ==========================================================================
   Entrar com Google / Apple (OpenID Connect, fluxo "authorization code" + PKCE).
   Nada de biblioteca de terceiros: o token de identidade é conferido com as chaves
   públicas do provedor (assinatura, emissor, público, validade e nonce).

   Variáveis (só no servidor):
   - GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
   - APPLE_CLIENT_ID (o "Services ID"), APPLE_TEAM_ID, APPLE_KEY_ID,
     APPLE_PRIVATE_KEY (conteúdo do arquivo .p8; "\n" literal também vale)
   Endereços de retorno a cadastrar nos provedores:
   - {site}/api/auth/google/callback   - {site}/api/auth/apple/callback
   ========================================================================== */

export type Provider = "google" | "apple";
export const PROVIDERS: Provider[] = ["apple", "google"];
export const providerLabel: Record<Provider, string> = { google: "Google", apple: "Apple" };

const env = (k: string) => process.env[k]?.trim() ?? "";

const appleKey = () => env("APPLE_PRIVATE_KEY").replace(/\\n/g, "\n");

/** Provedor configurado neste servidor (sem as chaves, o botão nem aparece) */
export function providerEnabled(p: Provider): boolean {
  if (p === "google") return !!(env("GOOGLE_CLIENT_ID") && env("GOOGLE_CLIENT_SECRET"));
  return !!(env("APPLE_CLIENT_ID") && env("APPLE_TEAM_ID") && env("APPLE_KEY_ID") && appleKey().includes("PRIVATE KEY"));
}

export const enabledProviders = () => PROVIDERS.filter(providerEnabled);

export function isProvider(v: string): v is Provider {
  return v === "google" || v === "apple";
}

export const redirectUri = (p: Provider) => `${siteUrl()}/api/auth/${p}/callback`;

const CONFIG = {
  google: {
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    issuers: ["https://accounts.google.com", "accounts.google.com"],
    jwks: createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs")),
  },
  apple: {
    authorize: "https://appleid.apple.com/auth/authorize",
    token: "https://appleid.apple.com/auth/token",
    issuers: ["https://appleid.apple.com"],
    jwks: createRemoteJWKSet(new URL("https://appleid.apple.com/auth/keys")),
  },
} as const;

const clientId = (p: Provider) => (p === "google" ? env("GOOGLE_CLIENT_ID") : env("APPLE_CLIENT_ID"));

/** A Apple não tem segredo fixo: é um JWT curto assinado com a chave .p8 (ES256) */
async function clientSecret(p: Provider) {
  if (p === "google") return env("GOOGLE_CLIENT_SECRET");
  const key = await importPKCS8(appleKey(), "ES256");
  return new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: env("APPLE_KEY_ID") })
    .setIssuer(env("APPLE_TEAM_ID"))
    .setSubject(env("APPLE_CLIENT_ID"))
    .setAudience("https://appleid.apple.com")
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(key);
}

/* ---------- cookie da tentativa (state, PKCE, nonce, destino) ---------- */

export const FLOW_COOKIE = "rs_oauth";
const FLOW_TTL_SEC = 10 * 60;
const b64url = (buf: Buffer) => buf.toString("base64url");
const flowKey = () => createHash("sha256").update(`oauth-flow:${env("AUTH_SECRET")}`).digest();

export type OAuthFlow = { provider: Provider; state: string; verifier: string; nonce: string; next: string | null };

/** Começa a tentativa: devolve a URL do provedor e o cookie assinado que a acompanha */
export async function startFlow(provider: Provider, next: string | null) {
  const flow: OAuthFlow = {
    provider,
    state: b64url(randomBytes(24)),
    verifier: b64url(randomBytes(48)),
    nonce: b64url(randomBytes(24)),
    next,
  };
  const challenge = b64url(createHash("sha256").update(flow.verifier).digest());
  const cookie = await new SignJWT({ ...flow })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience("vitraa-oauth")
    .setExpirationTime(`${FLOW_TTL_SEC}s`)
    .sign(flowKey());

  const params = new URLSearchParams({
    client_id: clientId(provider),
    redirect_uri: redirectUri(provider),
    response_type: "code",
    state: flow.state,
    nonce: flow.nonce,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  if (provider === "google") {
    params.set("scope", "openid email profile");
    params.set("prompt", "select_account");
  } else {
    // pedindo nome/e-mail, a Apple exige devolver por POST (form_post)
    params.set("scope", "name email");
    params.set("response_mode", "form_post");
  }
  return { url: `${CONFIG[provider].authorize}?${params}`, cookie, maxAge: FLOW_TTL_SEC };
}

export async function readFlow(cookie: string | undefined, provider: Provider): Promise<OAuthFlow | null> {
  if (!cookie) return null;
  try {
    const { payload } = await jwtVerify(cookie, flowKey(), { audience: "vitraa-oauth" });
    if (payload.provider !== provider || typeof payload.state !== "string" || typeof payload.verifier !== "string") return null;
    return {
      provider,
      state: payload.state,
      verifier: payload.verifier,
      nonce: String(payload.nonce ?? ""),
      next: typeof payload.next === "string" ? payload.next : null,
    };
  } catch {
    return null;
  }
}

/* ---------- troca do código e conferência do token ---------- */

export type OAuthProfile = {
  provider: Provider;
  subject: string;
  email: string;
  emailVerified: boolean;
  name: string;
  refreshToken: string | null;
};

export class OAuthError extends Error {}

export async function finishFlow(flow: OAuthFlow, code: string, appleUser?: string | null): Promise<OAuthProfile> {
  const p = flow.provider;
  const res = await fetch(CONFIG[p].token, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri(p),
      client_id: clientId(p),
      client_secret: await clientSecret(p),
      code_verifier: flow.verifier,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json().catch(() => ({}))) as { id_token?: string; refresh_token?: string; error?: string };
  if (!res.ok || !data.id_token) throw new OAuthError(`token ${p}: ${res.status} ${data.error ?? ""}`.trim());

  const { payload } = await jwtVerify(data.id_token, CONFIG[p].jwks, {
    issuer: [...CONFIG[p].issuers],
    audience: clientId(p),
  });
  if (!payload.sub) throw new OAuthError("token sem sub");
  if (payload.nonce !== flow.nonce) throw new OAuthError("nonce não confere");

  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  // Google manda booleano; a Apple às vezes manda "true" em texto
  const emailVerified = payload.email_verified === true || payload.email_verified === "true";
  let name = typeof payload.name === "string" ? payload.name : "";
  if (p === "apple" && !name && appleUser) name = appleName(appleUser);
  return {
    provider: p,
    subject: payload.sub,
    email,
    emailVerified,
    name: name.trim().slice(0, 80),
    refreshToken: p === "apple" ? (data.refresh_token ?? null) : null,
  };
}

/** A Apple só manda o nome na primeira vez, num campo "user" à parte (JSON) */
function appleName(raw: string) {
  try {
    const u = JSON.parse(raw) as { name?: { firstName?: string; lastName?: string } };
    return [u.name?.firstName, u.name?.lastName].filter(Boolean).join(" ");
  } catch {
    return "";
  }
}

/* ---------- refresh token da Apple: guardado cifrado, usado só para revogar ---------- */

const boxKey = () => createHash("sha256").update(`oauth-token:${env("AUTH_SECRET")}`).digest();

export function sealToken(plain: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", boxKey(), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `v1.${b64url(iv)}.${b64url(c.getAuthTag())}.${b64url(enc)}`;
}

export function openToken(sealed: string): string | null {
  const [v, iv, tag, enc] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || !enc) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", boxKey(), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(enc, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** Exigência da Apple: ao excluir a conta, revogar o acesso dado pelo "Entrar com a Apple" */
export async function revokeApple(sealedRefreshToken: string) {
  if (!providerEnabled("apple")) return false;
  const token = openToken(sealedRefreshToken);
  if (!token) return false;
  const res = await fetch("https://appleid.apple.com/auth/revoke", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env("APPLE_CLIENT_ID"),
      client_secret: await clientSecret("apple"),
      token,
      token_type_hint: "refresh_token",
    }),
    signal: AbortSignal.timeout(8_000),
  }).catch(() => null);
  return !!res?.ok;
}

/* ---------- avisos da Apple (servidor a servidor) ---------- */

export type AppleEvent = { type: string; sub: string };

/**
 * A Apple avisa por POST quando a pessoa tira a permissão do Vitraa, apaga o Apple ID
 * ou liga/desliga o encaminhamento do e-mail oculto. O corpo traz um JWT assinado
 * pela Apple (mesmas chaves do login) com o evento no campo "events".
 */
export async function verifyAppleEvent(payload: string): Promise<AppleEvent> {
  const { payload: claims } = await jwtVerify(payload, CONFIG.apple.jwks, {
    issuer: [...CONFIG.apple.issuers],
    audience: env("APPLE_CLIENT_ID"),
  });
  let events: unknown = claims.events;
  if (typeof events === "string") {
    try {
      events = JSON.parse(events);
    } catch {
      events = null;
    }
  }
  const e = (events ?? {}) as { type?: unknown; sub?: unknown };
  if (typeof e.type !== "string" || !e.type || typeof e.sub !== "string" || !e.sub) throw new OAuthError("evento da Apple incompleto");
  return { type: e.type, sub: e.sub };
}

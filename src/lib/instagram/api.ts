import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { siteUrl } from "@/lib/site";
import type { ApiMedia } from "./meta";

/* ==========================================================================
   Opção 2: conectar a conta do Instagram da loja pela API oficial da Meta
   ("Instagram API com login do Instagram", permissão instagram_business_basic).
   Só funciona com conta profissional (Comercial ou Criador de conteúdo).

   Desligado até existirem as variáveis (só no servidor, na Vercel):
   - INSTAGRAM_APP_ID, INSTAGRAM_APP_SECRET (painel do app na Meta > Instagram >
     Configuração da API com login do Instagram)
   - INSTAGRAM_GRAPH_VERSION (opcional, ex.: v23.0)
   Endereços a cadastrar no app da Meta (guia em docs/instagram.md):
   - retorno do login: {site}/api/instagram/retorno
   - desautorizar:     {site}/api/instagram/desautorizar
   - excluir dados:    {site}/api/instagram/excluir-dados
   ========================================================================== */

const env = (k: string) => process.env[k]?.trim() ?? "";

export const INSTAGRAM_SCOPE = "instagram_business_basic";
const AUTHORIZE = "https://www.instagram.com/oauth/authorize";
const TOKEN = "https://api.instagram.com/oauth/access_token";
const GRAPH = "https://graph.instagram.com";
const graphVersion = () => (/^v\d+\.\d+$/.test(env("INSTAGRAM_GRAPH_VERSION")) ? env("INSTAGRAM_GRAPH_VERSION") : "v23.0");

/** Conexão oficial ligada neste servidor (sem as chaves, o botão nem aparece no painel) */
export const instagramApiEnabled = () => !!(env("INSTAGRAM_APP_ID") && env("INSTAGRAM_APP_SECRET") && env("AUTH_SECRET"));
export const instagramAppSecret = () => env("INSTAGRAM_APP_SECRET");
export const instagramRedirectUri = () => `${siteUrl()}/api/instagram/retorno`;

export class InstagramApiError extends Error {}
/** token vencido ou acesso retirado: a loja precisa conectar de novo */
export class InstagramAuthError extends InstagramApiError {}

/* ---------- cookie da tentativa: amarra a volta do Instagram à loja de quem começou ---------- */

export const IG_COOKIE = "rs_ig";
const FLOW_TTL_SEC = 10 * 60;
const flowKey = () => createHash("sha256").update(`instagram-flow:${env("AUTH_SECRET")}`).digest();

export type InstagramFlow = { state: string; storeId: string };

export async function startInstagramFlow(storeId: string) {
  const flow: InstagramFlow = { state: randomBytes(24).toString("base64url"), storeId };
  const cookie = await new SignJWT({ ...flow })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience("vitraa-instagram")
    .setExpirationTime(`${FLOW_TTL_SEC}s`)
    .sign(flowKey());
  const params = new URLSearchParams({
    client_id: env("INSTAGRAM_APP_ID"),
    redirect_uri: instagramRedirectUri(),
    response_type: "code",
    scope: INSTAGRAM_SCOPE,
    state: flow.state,
  });
  return { url: `${AUTHORIZE}?${params}`, cookie, maxAge: FLOW_TTL_SEC };
}

export async function readInstagramFlow(cookie: string | undefined): Promise<InstagramFlow | null> {
  if (!cookie) return null;
  try {
    const { payload } = await jwtVerify(cookie, flowKey(), { audience: "vitraa-instagram" });
    if (typeof payload.state !== "string" || typeof payload.storeId !== "string") return null;
    return { state: payload.state, storeId: payload.storeId };
  } catch {
    return null;
  }
}

/* ---------- tokens ---------- */

async function json<T>(res: Response): Promise<T & { error?: unknown; error_message?: string }> {
  return (await res.json().catch(() => ({}))) as T & { error?: unknown; error_message?: string };
}

/** a Meta responde 400 com OAuthException (código 190) quando o token não vale mais */
function failure(res: Response, data: { error?: unknown; error_message?: string }, what: string): never {
  const err = (data.error ?? {}) as { code?: number; type?: string; message?: string };
  const msg = `${what}: ${res.status} ${err.message ?? data.error_message ?? ""}`.trim();
  if (err.code === 190 || err.type === "OAuthException" || res.status === 401) throw new InstagramAuthError(msg);
  throw new InstagramApiError(msg);
}

/** Troca o código da volta por um token de longa duração (60 dias) e confere a permissão */
export async function finishInstagramFlow(code: string): Promise<{ accessToken: string; expiresAt: Date; igUserId: string; username: string }> {
  const res = await fetch(TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({
      client_id: env("INSTAGRAM_APP_ID"),
      client_secret: env("INSTAGRAM_APP_SECRET"),
      grant_type: "authorization_code",
      redirect_uri: instagramRedirectUri(),
      code,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const data = await json<{ access_token?: string; user_id?: string | number; permissions?: string | string[] }>(res);
  if (!res.ok || !data.access_token) failure(res, data, "token");
  const perms = Array.isArray(data.permissions) ? data.permissions : String(data.permissions ?? "").split(",");
  if (data.permissions != null && !perms.map((p) => p.trim()).includes(INSTAGRAM_SCOPE)) throw new InstagramApiError("scope");

  // token curto (1 hora) → longo (60 dias)
  const long = await fetch(
    `${GRAPH}/access_token?${new URLSearchParams({ grant_type: "ig_exchange_token", client_secret: env("INSTAGRAM_APP_SECRET"), access_token: data.access_token })}`,
    { signal: AbortSignal.timeout(10_000) },
  );
  const ll = await json<{ access_token?: string; expires_in?: number }>(long);
  if (!long.ok || !ll.access_token) failure(long, ll, "token longo");

  const me = await fetchProfile(ll.access_token);
  return { accessToken: ll.access_token, expiresAt: expiry(ll.expires_in), ...me };
}

const expiry = (seconds: number | undefined) => new Date(Date.now() + Math.max(60, Number(seconds) || 60 * 24 * 3600) * 1000);

/** Renova o token de longa duração (precisa ter mais de 24 h e ainda valer) por mais 60 dias */
export async function refreshInstagramToken(accessToken: string): Promise<{ accessToken: string; expiresAt: Date }> {
  const res = await fetch(`${GRAPH}/refresh_access_token?${new URLSearchParams({ grant_type: "ig_refresh_token", access_token: accessToken })}`, {
    signal: AbortSignal.timeout(10_000),
  });
  const data = await json<{ access_token?: string; expires_in?: number }>(res);
  if (!res.ok || !data.access_token) failure(res, data, "renovar");
  return { accessToken: data.access_token, expiresAt: expiry(data.expires_in) };
}

/* ---------- leitura ---------- */

async function graph<T>(accessToken: string, path: string, params: Record<string, string>): Promise<T> {
  const qs = new URLSearchParams({ ...params, access_token: accessToken });
  const res = await fetch(`${GRAPH}/${graphVersion()}/${path}?${qs}`, { signal: AbortSignal.timeout(10_000), cache: "no-store" });
  const data = await json<T>(res);
  if (!res.ok) failure(res, data, path);
  return data;
}

export async function fetchProfile(accessToken: string): Promise<{ igUserId: string; username: string }> {
  const me = await graph<{ user_id?: string | number; id?: string; username?: string }>(accessToken, "me", { fields: "user_id,username" });
  const igUserId = String(me.user_id ?? me.id ?? "");
  if (!igUserId || !me.username) throw new InstagramApiError("perfil sem id ou nome");
  return { igUserId, username: me.username.slice(0, 60) };
}

/** Posts mais recentes da conta (sem stories), do mais novo ao mais antigo */
export async function fetchRecentMedia(accessToken: string, limit: number): Promise<ApiMedia[]> {
  const page = await graph<{ data?: ApiMedia[] }>(accessToken, "me/media", {
    fields: "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp",
    limit: String(Math.min(25, Math.max(1, limit))),
  });
  return Array.isArray(page.data) ? page.data : [];
}

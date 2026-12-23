import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { SignJWT, createRemoteJWKSet, jwtVerify } from "jose";
import { openToken, providerEnabled, redirectUri } from "./oauth";
import { DEFAULT_ZONE, type StoreZone } from "./store-zone";
import { eventDescription, eventTitle, slotTimes, type CalendarOrder } from "./calendar-feed";

/* ==========================================================================
   "Conectar Google Agenda": o lojista autoriza uma vez e o Vitraa cria a agenda
   "Vitraa · <loja>" na conta dele e põe lá cada atendimento aceito.

   Permissão mínima: só as agendas que o próprio app criou (calendar.app.created).
   O Vitraa não lê nem altera os outros compromissos do lojista.

   Variáveis (só no servidor): GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET (as do
   login) e GOOGLE_CALENDAR_ENABLED=1, ligada quando o projeto no Google Cloud
   tiver a Calendar API ativa e a permissão na tela de consentimento.
   O retorno é o mesmo endereço do login: {site}/api/auth/google/callback.
   ========================================================================== */

export const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.app.created";
const AUTHORIZE = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
const REVOKE = "https://oauth2.googleapis.com/revoke";
const API = "https://www.googleapis.com/calendar/v3";
const jwks = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

const env = (k: string) => process.env[k]?.trim() ?? "";

/** O botão só aparece com as chaves do Google e a chave de liberação ligada */
export const calendarConnectEnabled = () => providerEnabled("google") && env("GOOGLE_CALENDAR_ENABLED") === "1";

/** Erro genérico da conexão (mensagem curta, sem dados do cliente) */
export class CalendarError extends Error {}
/** O Google recusou o acesso (lojista revogou, token inválido): precisa conectar de novo */
export class CalendarAuthError extends CalendarError {}

/* ---------- cookie da tentativa ---------- */

export const GCAL_COOKIE = "rs_gcal";
const FLOW_TTL_SEC = 10 * 60;
const b64url = (buf: Buffer) => buf.toString("base64url");
const flowKey = () => createHash("sha256").update(`gcal-flow:${env("AUTH_SECRET")}`).digest();

export type CalendarFlow = { state: string; verifier: string; nonce: string; storeId: string };

/** Começa a conexão: URL do Google e o cookie assinado que amarra a volta a esta loja */
export async function startCalendarFlow(storeId: string) {
  const flow: CalendarFlow = { state: b64url(randomBytes(24)), verifier: b64url(randomBytes(48)), nonce: b64url(randomBytes(24)), storeId };
  const cookie = await new SignJWT({ ...flow })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience("vitraa-gcal")
    .setExpirationTime(`${FLOW_TTL_SEC}s`)
    .sign(flowKey());
  const params = new URLSearchParams({
    client_id: env("GOOGLE_CLIENT_ID"),
    redirect_uri: redirectUri("google"),
    response_type: "code",
    scope: `openid email ${CALENDAR_SCOPE}`,
    // offline + consent: o Google devolve o refresh token (sem ele não dá para escrever depois)
    access_type: "offline",
    prompt: "consent select_account",
    state: flow.state,
    nonce: flow.nonce,
    code_challenge: b64url(createHash("sha256").update(flow.verifier).digest()),
    code_challenge_method: "S256",
  });
  return { url: `${AUTHORIZE}?${params}`, cookie, maxAge: FLOW_TTL_SEC };
}

export async function readCalendarFlow(cookie: string | undefined): Promise<CalendarFlow | null> {
  if (!cookie) return null;
  try {
    const { payload } = await jwtVerify(cookie, flowKey(), { audience: "vitraa-gcal" });
    if (typeof payload.state !== "string" || typeof payload.verifier !== "string" || typeof payload.storeId !== "string") return null;
    return { state: payload.state, verifier: payload.verifier, nonce: String(payload.nonce ?? ""), storeId: payload.storeId };
  } catch {
    return null;
  }
}

/** Troca o código pelos tokens e confere: permissão da agenda concedida, refresh token e e-mail */
export async function finishCalendarFlow(flow: CalendarFlow, code: string): Promise<{ email: string; accessToken: string; refreshToken: string }> {
  const res = await fetch(TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri("google"),
      client_id: env("GOOGLE_CLIENT_ID"),
      client_secret: env("GOOGLE_CLIENT_SECRET"),
      code_verifier: flow.verifier,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; id_token?: string; scope?: string; error?: string };
  if (!res.ok || !data.access_token) throw new CalendarError(`token: ${res.status} ${data.error ?? ""}`.trim());
  // conexão recusada depois da troca: o acesso recém-dado não fica pendurado na conta do lojista
  const refuse = async (why: string) => {
    await revokeRaw(data.refresh_token ?? data.access_token ?? "");
    return new CalendarError(why);
  };
  // o Google deixa a pessoa desmarcar permissões: sem a da agenda não há o que conectar
  if (!(data.scope ?? "").split(/\s+/).includes(CALENDAR_SCOPE)) throw await refuse("scope");
  if (!data.refresh_token) throw await refuse("refresh");
  if (!data.id_token) throw await refuse("id_token");
  const { payload } = await jwtVerify(data.id_token, jwks, {
    issuer: ["https://accounts.google.com", "accounts.google.com"],
    audience: env("GOOGLE_CLIENT_ID"),
  });
  if (payload.nonce !== flow.nonce) throw new CalendarError("nonce");
  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase().slice(0, 200) : "";
  return { email, accessToken: data.access_token, refreshToken: data.refresh_token };
}

/** Token de acesso novo a partir do refresh token guardado (cifrado) */
export async function freshAccessToken(sealedRefreshToken: string): Promise<string> {
  const refresh = openToken(sealedRefreshToken);
  if (!refresh) throw new CalendarAuthError("refresh ilegível");
  const res = await fetch(TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refresh,
      client_id: env("GOOGLE_CLIENT_ID"),
      client_secret: env("GOOGLE_CLIENT_SECRET"),
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; error?: string };
  // invalid_grant: o lojista tirou o acesso do Vitraa na conta Google (ou o token expirou).
  // Outros erros (ex.: invalid_client, chave do servidor errada num deploy) NÃO são culpa do
  // lojista: são falha passageira, e a loja não pode ficar marcada como "revogada" por isso.
  if (data.error === "invalid_grant") throw new CalendarAuthError("invalid_grant");
  if (!res.ok || !data.access_token) throw new CalendarError(`refresh: ${res.status} ${data.error ?? ""}`.trim());
  return data.access_token;
}

/** Tira o acesso do Vitraa na conta Google (ao desconectar) */
export async function revokeGoogleToken(sealedRefreshToken: string): Promise<boolean> {
  const token = openToken(sealedRefreshToken);
  return token ? revokeRaw(token) : false;
}

async function revokeRaw(token: string): Promise<boolean> {
  if (!token) return false;
  const res = await fetch(REVOKE, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token }),
    signal: AbortSignal.timeout(8_000),
  }).catch(() => null);
  return !!res?.ok;
}

/* ---------- API da agenda ---------- */

/** espera antes da segunda tentativa (o teste zera para não atrasar) */
const RETRY_WAIT_MS = process.env.VITEST ? 0 : 600;
/** limite de uso (403/429) e erro do lado do Google (5xx): vale tentar mais uma vez */
const transient = (status: number) => status === 403 || status === 429 || status >= 500;

async function api(accessToken: string, method: string, path: string, body?: unknown): Promise<Response> {
  const call = () =>
    fetch(`${API}${path}`, {
      method,
      headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(10_000),
    });
  let res = await call();
  if (transient(res.status)) {
    await new Promise((r) => setTimeout(r, RETRY_WAIT_MS));
    res = await call();
  }
  // 401: acesso revogado. (403 pode ser limite de uso ou API desligada: não desconecta a loja)
  if (res.status === 401) throw new CalendarAuthError("api 401");
  return res;
}

/** Cria a agenda "Vitraa · <loja>" na conta do lojista e devolve o id dela */
export async function createVitraaCalendar(accessToken: string, storeName: string, tz: StoreZone = DEFAULT_ZONE): Promise<string> {
  const res = await api(accessToken, "POST", "/calendars", {
    summary: `Vitraa · ${storeName.replace(/\s+/g, " ").trim()}`.slice(0, 120),
    description: "Atendimentos aceitos no Vitraa. Criada e atualizada pelo Vitraa.",
    timeZone: tz,
  });
  const data = (await res.json().catch(() => ({}))) as { id?: string };
  if (!res.ok || !data.id) throw new CalendarError(`calendar: ${res.status}`);
  return data.id;
}

/** Id do evento no Google: estável por pedido e só com os caracteres que o Google aceita (0-9, a-v) */
export const googleEventId = (orderId: string) => createHash("sha256").update(`vitraa-order:${orderId}`).digest("hex");

const iso = (stamp: string) => `${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6, 8)}`;
const isoTime = (stamp: string) => `${iso(stamp)}T${stamp.slice(9, 11)}:${stamp.slice(11, 13)}:${stamp.slice(13, 15)}Z`;

export type GoogleEvent = {
  id: string;
  /** sempre "confirmed": um evento que o lojista apagou na mão volta quando o pedido muda */
  status: "confirmed";
  summary: string;
  description: string;
  location?: string;
  start: { dateTime: string; timeZone: string } | { date: string };
  end: { dateTime: string; timeZone: string } | { date: string };
  source: { title: string; url: string };
};

/** O evento do pedido no formato da API (null = pedido sem dia) */
export function googleEvent(o: CalendarOrder, panelUrl: string): GoogleEvent | null {
  const t = slotTimes(o.preferredSlot, o.slotMinutes, o.tz);
  if (!t) return null;
  const timeZone = o.tz ?? DEFAULT_ZONE;
  return {
    id: googleEventId(o.id),
    status: "confirmed",
    summary: eventTitle(o),
    description: eventDescription(o, panelUrl),
    ...(o.mode === "DELIVERY" && o.address ? { location: o.address.replace(/\s+/g, " ").trim() } : {}),
    start: t.allDay ? { date: iso(t.start) } : { dateTime: isoTime(t.start), timeZone },
    end: t.allDay ? { date: iso(t.end) } : { dateTime: isoTime(t.end), timeZone },
    source: { title: "Vitraa", url: panelUrl },
  };
}

/** A agenda guardada ainda existe na conta do lojista? */
export async function calendarExists(accessToken: string, calendarId: string): Promise<boolean> {
  const res = await api(accessToken, "GET", `/calendars/${encodeURIComponent(calendarId)}`);
  return res.ok;
}

/**
 * Grava o evento do pedido com um id estável: atualiza (PUT) e, se não existe, cria (POST).
 * `fresh`: agenda recém-criada ou envio em lote — cria direto e só atualiza se já existir (409).
 * "calendar-gone": o lojista apagou a agenda Vitraa — quem chama recria e tenta de novo.
 */
export async function upsertEvent(
  accessToken: string,
  calendarId: string,
  o: CalendarOrder,
  panelUrl: string,
  opts: { fresh?: boolean } = {},
): Promise<"ok" | "skipped" | "calendar-gone"> {
  const event = googleEvent(o, panelUrl);
  if (!event) return "skipped";
  const base = `/calendars/${encodeURIComponent(calendarId)}/events`;
  const put = () => api(accessToken, "PUT", `${base}/${event.id}`, event);
  const post = () => api(accessToken, "POST", base, event);
  if (opts.fresh) {
    const created = await post();
    if (created.ok) return "ok";
    if (created.status === 404) return "calendar-gone";
    if (created.status !== 409) throw new CalendarError(`event post: ${created.status}`);
    const updated = await put();
    if (updated.ok) return "ok";
    throw new CalendarError(`event put: ${updated.status}`);
  }
  const updated = await put();
  if (updated.ok) return "ok";
  if (updated.status !== 404) throw new CalendarError(`event put: ${updated.status}`);
  const created = await post();
  if (created.ok) return "ok";
  if (created.status === 404) return "calendar-gone";
  // dois envios do mesmo pedido ao mesmo tempo: o outro criou primeiro; atualiza por cima
  if (created.status === 409 && (await put()).ok) return "ok";
  throw new CalendarError(`event post: ${created.status}`);
}

/** Tira o evento do pedido (cancelado). Evento ou agenda que já não existem não são erro. */
export async function deleteEvent(accessToken: string, calendarId: string, orderId: string): Promise<void> {
  const res = await api(accessToken, "DELETE", `/calendars/${encodeURIComponent(calendarId)}/events/${googleEventId(orderId)}`);
  if (res.ok || res.status === 404 || res.status === 410) return;
  throw new CalendarError(`event delete: ${res.status}`);
}

import "server-only";
import { createHmac } from "node:crypto";
import { graphBase } from "./config";

/* ==========================================================================
   Chamadas à Graph API (WhatsApp Cloud API) com o token da empresa do lojista,
   recebido no Cadastro Incorporado. Só no servidor; o token nunca vai para log.
   ========================================================================== */

export class WhatsAppApiError extends Error {
  constructor(
    message: string,
    readonly code?: number,
  ) {
    super(message);
  }
}
/** token vencido ou acesso retirado: a loja precisa conectar de novo */
export class WhatsAppAuthError extends WhatsAppApiError {}

const env = (k: string) => process.env[k]?.trim() ?? "";
const TIMEOUT_MS = 10_000;

type GraphError = { error?: { message?: string; code?: number } };

async function graph<T>(path: string, init: { method?: "GET" | "POST" | "DELETE"; token?: string; body?: unknown; query?: Record<string, string> } = {}): Promise<T> {
  const url = new URL(`${graphBase()}/${path}`);
  for (const [k, v] of Object.entries(init.query ?? {})) url.searchParams.set(k, v);
  const headers: Record<string, string> = {};
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method: init.method ?? "GET",
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    throw new WhatsAppApiError("Sem resposta da Meta");
  }
  const data = (await res.json().catch(() => ({}))) as T & GraphError;
  if (!res.ok || data.error) {
    const code = data.error?.code;
    const msg = `Meta ${res.status}${code ? ` (${code})` : ""}: ${String(data.error?.message ?? "erro").slice(0, 120)}`;
    // 190: token inválido/vencido; 200 e 10: permissão retirada
    if (code === 190 || code === 200 || code === 10 || res.status === 401) throw new WhatsAppAuthError(msg, code);
    throw new WhatsAppApiError(msg, code);
  }
  return data;
}

/** Troca o código do Cadastro Incorporado (vale 5 min) pelo token da empresa do lojista */
export async function exchangeCode(code: string): Promise<string> {
  const r = await graph<{ access_token?: string }>("oauth/access_token", {
    query: { client_id: env("WHATSAPP_APP_ID"), client_secret: env("WHATSAPP_APP_SECRET"), code },
  });
  if (!r.access_token) throw new WhatsAppApiError("A Meta não devolveu o token");
  return r.access_token;
}

/**
 * Confere com a Meta que o número veio mesmo daquele WABA e que o token enxerga os dois
 * (os ids chegam pelo navegador: não dá para confiar neles sozinhos).
 */
export async function checkAssets(token: string, wabaId: string, phoneNumberId: string) {
  const r = await graph<{ data?: { id?: string; display_phone_number?: string; verified_name?: string }[] }>(`${encodeURIComponent(wabaId)}/phone_numbers`, {
    token,
    query: { fields: "id,display_phone_number,verified_name" },
  });
  const pn = (r.data ?? []).find((p) => p.id === phoneNumberId);
  if (!pn) throw new WhatsAppApiError("O número não pertence a esta conta do WhatsApp");
  return { displayPhone: pn.display_phone_number ?? "", verifiedName: pn.verified_name ?? "" };
}

/**
 * A chave secreta do servidor é mesmo a do app que gerou o token? Manda só a prova (HMAC do token);
 * a Meta recusa se a chave for outra. Com a chave errada, todo aviso do webhook seria recusado.
 */
export async function checkAppSecret(token: string, phoneNumberId: string): Promise<boolean> {
  const proof = createHmac("sha256", env("WHATSAPP_APP_SECRET")).update(token).digest("hex");
  try {
    await graph(encodeURIComponent(phoneNumberId), { token, query: { fields: "id", appsecret_proof: proof } });
    return true;
  } catch (e) {
    if (e instanceof WhatsAppApiError && /appsecret_proof/i.test(e.message)) return false;
    throw e;
  }
}

/** Faz a Meta mandar os avisos (mensagens, respostas do lojista, desconexão) deste WABA para o Vitraa */
export async function subscribeApp(token: string, wabaId: string) {
  await graph(`${encodeURIComponent(wabaId)}/subscribed_apps`, { method: "POST", token });
}

/** Desconexão pelo painel: para de receber os avisos deste WABA (falha só vai para o log) */
export async function unsubscribeApp(token: string, wabaId: string) {
  try {
    await graph(`${encodeURIComponent(wabaId)}/subscribed_apps`, { method: "DELETE", token });
  } catch (e) {
    console.error(JSON.stringify({ event: "wa_unsubscribe_failed", error: e instanceof Error ? e.message : "erro" }));
  }
}

/**
 * Coexistência: pede a sincronização dos contatos e do histórico (só vale nas primeiras 24 h, uma vez
 * cada). O Vitraa não guarda o histórico, mas a Meta exige o pedido. Falha aqui não desfaz a conexão.
 */
export async function requestSync(token: string, phoneNumberId: string) {
  for (const sync_type of ["smb_app_state_sync", "history"]) {
    try {
      await graph(`${encodeURIComponent(phoneNumberId)}/smb_app_data`, { method: "POST", token, body: { messaging_product: "whatsapp", sync_type } });
    } catch (e) {
      console.error(JSON.stringify({ event: "wa_sync_failed", sync_type, error: e instanceof Error ? e.message : "erro" }));
    }
  }
}

/**
 * Manda texto pelo número da loja (para o telefone ou, sem ele, para o identificador do cliente). Recusa comum (ex.: 131047, fora da janela de 24 h) volta como
 * { ok: false, code }; token recusado lança WhatsAppAuthError.
 */
export async function sendText(conn: { phoneNumberId: string; token: string }, to: string, body: string): Promise<{ ok: true; id: string } | { ok: false; code?: number }> {
  try {
    const r = await graph<{ messages?: { id?: string }[] }>(`${encodeURIComponent(conn.phoneNumberId)}/messages`, {
      method: "POST",
      token: conn.token,
      body: { messaging_product: "whatsapp", recipient_type: "individual", ...(/^\d+$/.test(to) ? { to } : { recipient: to }), type: "text", text: { preview_url: true, body: body.slice(0, 4096) } },
    });
    return { ok: true, id: r.messages?.[0]?.id ?? "" };
  } catch (e) {
    if (e instanceof WhatsAppAuthError) throw e;
    return { ok: false, code: e instanceof WhatsAppApiError ? e.code : undefined };
  }
}

type HealthEntity = { entity_type?: string; can_send_message?: string; additional_info?: string[]; errors?: { error_code?: number; error_description?: string; possible_solution?: string }[] };

/** Por que a Meta não deixa enviar: quem está bloqueado (empresa, conta, número, app) e a explicação dela */
export async function sendHealth(token: string, phoneNumberId: string) {
  const r = await graph<{ health_status?: { can_send_message?: string; entities?: HealthEntity[] } }>(encodeURIComponent(phoneNumberId), { token, query: { fields: "health_status" } });
  return (r.health_status?.entities ?? [])
    .filter((e) => e.can_send_message !== "AVAILABLE")
    .map((e) => ({
      entity: e.entity_type,
      status: e.can_send_message,
      errors: (e.errors ?? []).slice(0, 3).map((x) => ({ code: x.error_code, why: x.error_description?.slice(0, 200), fix: x.possible_solution?.slice(0, 200) })),
    }));
}

export type AccountReport = {
  entities: { entity: string; status: string; notes: string[]; errors: { code?: number; why?: string; fix?: string }[] }[];
  /** SANDBOX = número de teste */
  mode: string;
  phoneStatus: string;
  review: string;
  verification: string;
};

/** Retrato da conta para o diagnóstico do painel. Só a chave recusada é erro; campo que a Meta não conhece fica vazio. */
export async function accountReport(token: string, wabaId: string, phoneNumberId: string): Promise<AccountReport> {
  const read = async <T extends object>(id: string, fields: string): Promise<Partial<T>> => {
    try {
      return await graph<T>(encodeURIComponent(id), { token, query: { fields } });
    } catch (e) {
      if (e instanceof WhatsAppAuthError) throw e;
      return {};
    }
  };
  const [h, phone, waba] = await Promise.all([
    read<{ health_status: { entities?: HealthEntity[] } }>(phoneNumberId, "health_status"),
    read<{ status: string; account_mode: string }>(phoneNumberId, "status,account_mode"),
    read<{ account_review_status: string; business_verification_status: string }>(wabaId, "account_review_status,business_verification_status"),
  ]);
  return {
    entities: (h.health_status?.entities ?? []).map((e) => ({
      entity: e.entity_type ?? "",
      status: e.can_send_message ?? "",
      notes: (e.additional_info ?? []).slice(0, 3).map((n) => String(n).slice(0, 300)),
      errors: (e.errors ?? []).slice(0, 3).map((x) => ({ code: x.error_code, why: x.error_description?.slice(0, 300), fix: x.possible_solution?.slice(0, 300) })),
    })),
    mode: phone.account_mode ?? "",
    phoneStatus: phone.status ?? "",
    review: waba.account_review_status ?? "",
    verification: waba.business_verification_status ?? "",
  };
}

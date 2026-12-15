import "server-only";

/**
 * Chamadas à API de caixas de entrada do Resend (atendimento@).
 * `{inbox}` aceita o id ou o próprio endereço da caixa.
 */

const API = "https://api.resend.com";

export const SUPPORT_INBOX = () => process.env.SUPPORT_INBOX?.trim() || "atendimento@vitraa.com.br";

export type ThreadEmail = {
  id: string;
  direction: "inbound" | "outbound";
  from: string;
  to: string[];
  reply_to?: string[] | null;
  subject: string;
  text?: string | null;
  html?: string | null;
};

/** Cliente da API (trocável nos testes) */
export type InboxApi = {
  getEmail(threadId: string, emailId: string): Promise<ThreadEmail>;
  reply(threadId: string, emailId: string, body: { text: string; html: string }): Promise<void>;
  forward(threadId: string, emailId: string, body: { to: string; text: string; html: string }): Promise<void>;
  moveTo(threadId: string, folder: "spam" | "archive"): Promise<void>;
  markRead(threadId: string): Promise<void>;
};

async function call(path: string, init: RequestInit = {}) {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("RESEND_API_KEY ausente");
  const r = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) throw new Error(`Resend ${init.method ?? "GET"} ${path.split("/").slice(0, 4).join("/")}: ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.status === 204 ? null : r.json();
}

export function resendInboxApi(inbox = SUPPORT_INBOX()): InboxApi {
  const base = `/inboxes/${encodeURIComponent(inbox)}/threads`;
  return {
    getEmail: async (t, e) => (await call(`${base}/${t}/emails/${e}`)) as ThreadEmail,
    reply: async (t, e, body) => void (await call(`${base}/${t}/emails/${e}/reply`, { method: "POST", body: JSON.stringify(body) })),
    forward: async (t, e, body) => void (await call(`${base}/${t}/emails/${e}/forward`, { method: "POST", body: JSON.stringify(body) })),
    moveTo: async (t, folder) => void (await call(`${base}/${t}`, { method: "PATCH", body: JSON.stringify({ folder }) })),
    markRead: async (t) => void (await call(`${base}/${t}`, { method: "PATCH", body: JSON.stringify({ read: true }) })),
  };
}

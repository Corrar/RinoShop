import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Assinatura dos webhooks do Resend (Svix): HMAC-SHA256 de `${id}.${timestamp}.${corpo}`
 * com o segredo `whsec_...` (base64), em base64, no cabeçalho `svix-signature` ("v1,<assinatura>").
 */
export function verifyWebhook(
  body: string,
  headers: { id: string | null; timestamp: string | null; signature: string | null },
  secret: string,
  now = Date.now(),
): boolean {
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature || !secret) return false;
  const ts = Number(timestamp);
  // mais de 5 minutos de diferença: entrega velha ou repetida de propósito
  if (!Number.isFinite(ts) || Math.abs(now / 1000 - ts) > 5 * 60) return false;
  let key: Buffer;
  try {
    key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  } catch {
    return false;
  }
  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest();
  return signature.split(" ").some((part) => {
    const [version, sig] = part.split(",");
    if (version !== "v1" || !sig) return false;
    const got = Buffer.from(sig, "base64");
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
}

/** Evento `inbox.email.received` (só o que usamos) */
export type InboxEmailReceived = {
  type: "inbox.email.received";
  data: {
    inbox_id: string;
    thread_id: string;
    email_id: string;
    source?: string;
    email?: { id: string; direction: "inbound" | "outbound"; from: string; to?: string[]; subject?: string };
  };
};

export function parseInboxEvent(body: string): InboxEmailReceived | null {
  try {
    const e = JSON.parse(body) as InboxEmailReceived;
    if (e?.type !== "inbox.email.received" || !e.data?.thread_id || !e.data?.email_id) return null;
    return e;
  } catch {
    return null;
  }
}

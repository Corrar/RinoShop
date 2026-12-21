/* Avisos da Meta (webhook) → eventos que o Vitraa usa. Ignora o resto (status de entrega etc.). */

export type WebhookEvent =
  | { kind: "inbound"; phoneNumberId: string; waId: string; name: string; messageId: string; text: string; at: Date }
  | { kind: "echo"; phoneNumberId: string; waId: string; at: Date }
  | { kind: "disconnected"; wabaId: string; reason: string };

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const when = (ts: unknown) => {
  const n = Number(ts);
  return Number.isFinite(n) && n > 0 ? new Date(n * 1000) : new Date();
};
const isWaId = (v: string) => /^\d{8,15}$/.test(v);

/** desligamentos do número (o lojista tirou o Vitraa, o celular ficou parado, a conta foi banida…) */
const DISCONNECT = /REMOVED|DISCONNECT|INACTIV|BANNED|DELETED|ACCOUNT_RESTRICTION|OFFBOARD/i;

export function parseWebhook(body: unknown): WebhookEvent[] {
  const root = obj(body);
  if (!root || root.object !== "whatsapp_business_account") return [];
  const out: WebhookEvent[] = [];
  for (const entry of arr(root.entry)) {
    const e = obj(entry);
    for (const change of arr(e?.changes)) {
      const c = obj(change);
      const value = obj(c?.value);
      if (!c || !value) continue;
      const phoneNumberId = str(obj(value.metadata)?.phone_number_id);
      if (c.field === "messages" && phoneNumberId) {
        const names = new Map<string, string>();
        for (const ct of arr(value.contacts)) {
          const x = obj(ct);
          if (x) names.set(str(x.wa_id), str(obj(x.profile)?.name).slice(0, 60));
        }
        for (const m of arr(value.messages)) {
          const x = obj(m);
          const waId = str(x?.from);
          const messageId = str(x?.id);
          if (!x || !isWaId(waId) || !messageId) continue;
          out.push({
            kind: "inbound",
            phoneNumberId,
            waId,
            name: names.get(waId) ?? "",
            messageId,
            text: x.type === "text" ? str(obj(x.text)?.body).slice(0, 2000) : "",
            at: when(x.timestamp),
          });
        }
      } else if (c.field === "smb_message_echoes" && phoneNumberId) {
        for (const m of arr(value.message_echoes)) {
          const x = obj(m);
          const waId = str(x?.to);
          if (x && isWaId(waId)) out.push({ kind: "echo", phoneNumberId, waId, at: when(x.timestamp) });
        }
      } else if (c.field === "account_update") {
        // o motivo vem em disconnection_info (ex.: PRIMARY_INACTIVITY: celular parado ~14 dias)
        const reason = str(obj(value.disconnection_info)?.reason) || str(value.event);
        const event = str(value.event);
        const wabaId = str(obj(value.waba_info)?.waba_id) || str(e?.id);
        if (wabaId && (DISCONNECT.test(event) || DISCONNECT.test(reason))) out.push({ kind: "disconnected", wabaId, reason });
      }
    }
  }
  return out;
}

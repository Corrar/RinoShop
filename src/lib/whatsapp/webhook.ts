/* Avisos da Meta (webhook) → eventos que o Vitraa usa. Ignora o resto (enviado, lido etc.). */

export type WebhookEvent =
  | { kind: "inbound"; phoneNumberId: string; waId: string; name: string; messageId: string; text: string; at: Date }
  | { kind: "echo"; phoneNumberId: string; waId: string; at: Date }
  /** a Meta aceitou a resposta, mas não entregou (o motivo vem depois, em separado) */
  | { kind: "failed"; phoneNumberId: string; waId: string; code: number | null }
  | { kind: "delivered"; phoneNumberId: string }
  | { kind: "disconnected"; wabaId: string; reason: string };

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const when = (ts: unknown) => {
  const n = Number(ts);
  return Number.isFinite(n) && n > 0 ? new Date(n * 1000) : new Date();
};
/** telefone (wa_id) ou, para quem tem nome de usuário e não mostra o telefone, o identificador "BR.1349…" */
const isWaId = (v: string) => /^\d{8,15}$/.test(v) || /^[A-Z]{2}\.[A-Za-z0-9]{1,128}$/.test(v);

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
          if (!x) continue;
          for (const id of [str(x.wa_id), str(x.user_id)]) if (id) names.set(id, str(obj(x.profile)?.name).slice(0, 60));
        }
        for (const m of arr(value.messages)) {
          const x = obj(m);
          const waId = str(x?.from) || str(x?.from_user_id);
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
        for (const st of arr(value.statuses)) {
          const x = obj(st);
          if (x?.status === "delivered") out.push({ kind: "delivered", phoneNumberId });
          if (x?.status !== "failed") continue;
          const code = Number(obj(arr(x.errors)[0])?.code);
          out.push({ kind: "failed", phoneNumberId, waId: str(x.recipient_id) || str(x.recipient_user_id), code: Number.isFinite(code) ? code : null });
        }
      } else if (c.field === "smb_message_echoes" && phoneNumberId) {
        for (const m of arr(value.message_echoes)) {
          const x = obj(m);
          const waId = str(x?.to) || str(x?.to_user_id);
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

/** Resumo de um aviso sem uso, para o registro: só tipos e códigos de erro, nunca dados do cliente */
export function describeIgnored(body: unknown) {
  const fields = new Set<string>();
  const statuses = new Set<string>();
  let messages = 0;
  for (const entry of arr(obj(body)?.entry)) {
    for (const change of arr(obj(entry)?.changes)) {
      const c = obj(change);
      fields.add(str(c?.field).slice(0, 40));
      const value = obj(c?.value);
      messages += arr(value?.messages).length;
      for (const st of arr(value?.statuses)) {
        const x = obj(st);
        const code = Number(obj(arr(x?.errors)[0])?.code);
        statuses.add(`${str(x?.status).slice(0, 20)}${Number.isFinite(code) ? `:${code}` : ""}`);
      }
    }
  }
  return { fields: [...fields], statuses: [...statuses], messages };
}

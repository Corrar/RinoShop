import { after, NextResponse } from "next/server";
import { runSupportAgent } from "@/lib/support-inbox/agent";
import { handleSupportEmail } from "@/lib/support-inbox/handle";
import { resendInboxApi, SUPPORT_INBOX } from "@/lib/support-inbox/resend";
import { parseInboxEvent, verifyWebhook } from "@/lib/support-inbox/webhook";

export const dynamic = "force-dynamic";
// o agente leva de 10 a 60 s; o Resend recebe o "ok" antes e o resto roda depois
export const maxDuration = 120;

const json = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Webhook do Resend (evento inbox.email.received) para a caixa atendimento@.
 * Sem RESEND_WEBHOOK_SECRET ou com assinatura errada: recusa.
 */
export async function POST(req: Request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET?.trim();
  const body = await req.text();
  const ok =
    !!secret &&
    verifyWebhook(
      body,
      { id: req.headers.get("svix-id"), timestamp: req.headers.get("svix-timestamp"), signature: req.headers.get("svix-signature") },
      secret,
    );
  if (!ok) return json({ ok: false }, 401);

  const ev = parseInboxEvent(body);
  // outros eventos ou outra caixa: confirma e ignora
  if (!ev) return json({ ok: true, ignored: true });
  const inbox = SUPPORT_INBOX().toLowerCase();
  const to = (ev.data.email?.to ?? []).map((t) => t.toLowerCase());
  if (ev.data.email?.direction === "outbound" || (to.length && !to.some((t) => t.includes(inbox)) && ev.data.inbox_id !== process.env.SUPPORT_INBOX_ID))
    return json({ ok: true, ignored: true });

  after(async () => {
    try {
      const r = await handleSupportEmail(
        { threadId: ev.data.thread_id, emailId: ev.data.email_id, from: ev.data.email?.from },
        { api: resendInboxApi(), agent: (e) => runSupportAgent(e), owner: process.env.SUPPORT_OWNER_EMAIL?.trim() || null },
      );
      console.log(JSON.stringify({ event: "atendimento", ...r }));
    } catch (e) {
      console.error("[atendimento] falhou", e);
    }
  });
  return json({ ok: true });
}

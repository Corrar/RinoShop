import { after, NextResponse } from "next/server";
import { runSupportAgent } from "@/lib/support-inbox/agent";
import { sendEmail } from "@/lib/email";
import { getSettings } from "@/lib/settings";
import { handleSupportEmail, toHtml } from "@/lib/support-inbox/handle";
import { resendInboxApi, SUPPORT_INBOX } from "@/lib/support-inbox/resend";
import { parseInboxEvent, verifyWebhook } from "@/lib/support-inbox/webhook";

export const dynamic = "force-dynamic";
// o Resend recebe o "ok" antes e o resto roda depois. Pior caso: ler (20 s) + agente (60 s, sem
// repetir) + responder (20 s) + encaminhar (20 s) + aviso por fora; 180 s dá folga para tudo
export const maxDuration = 180;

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

  const owner = process.env.SUPPORT_OWNER_EMAIL?.trim() || null;
  const alert = ({ subject, text }: { subject: string; text: string }) =>
    owner ? sendEmail(owner, subject, toHtml(text), text) : Promise.resolve(false);
  after(async () => {
    try {
      const supportPhone = await getSettings()
        .then((s) => s.supportPhone)
        .catch(() => null);
      const r = await handleSupportEmail(
        { threadId: ev.data.thread_id, emailId: ev.data.email_id, from: ev.data.email?.from, subject: ev.data.email?.subject },
        { api: resendInboxApi(), agent: (e) => runSupportAgent(e, undefined, { supportPhone }), owner, alert },
      );
      console.log(JSON.stringify({ event: "atendimento", ...r }));
    } catch (e) {
      console.error("[atendimento] falhou", e);
      // falha inesperada (banco fora, por exemplo): avisa para o e-mail não ficar parado em silêncio
      await alert({
        subject: "Atendimento: e-mail sem resposta",
        text: `Chegou um e-mail em atendimento@vitraa.com.br${ev.data.email?.from ? ` de ${ev.data.email.from}` : ""}, mas o atendimento automático falhou antes de responder.\n\nErro: ${String(e).slice(0, 200)}\n\nAbra a caixa atendimento@ no painel do Resend e responda por lá.`,
      }).catch(() => false);
    }
  });
  return json({ ok: true });
}

import { after } from "next/server";
import { whatsappEnabled } from "@/lib/whatsapp/config";
import { processEvents } from "@/lib/whatsapp/inbound";
import { validSignature } from "@/lib/whatsapp/signature";
import { describeIgnored, parseWebhook } from "@/lib/whatsapp/webhook";

/* Avisos da Meta do WhatsApp das lojas conectadas (mensagens, respostas do lojista, desconexão). */

export const dynamic = "force-dynamic";
const MAX_BODY = 3 * 1024 * 1024;

/** Verificação do endereço, feita pela Meta ao cadastrar o webhook */
export async function GET(request: Request) {
  if (!whatsappEnabled()) return new Response("Not found", { status: 404 });
  const q = new URL(request.url).searchParams;
  const ok = q.get("hub.mode") === "subscribe" && q.get("hub.verify_token") === process.env.WHATSAPP_VERIFY_TOKEN?.trim();
  if (!ok) return new Response("Forbidden", { status: 403 });
  return new Response(q.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
}

export async function POST(request: Request) {
  if (!whatsappEnabled()) return new Response("Not found", { status: 404 });
  const raw = await request.text();
  if (raw.length > MAX_BODY) return new Response("Too large", { status: 413 });
  const signature = request.headers.get("x-hub-signature-256");
  if (!validSignature(raw, signature, process.env.WHATSAPP_APP_SECRET?.trim() ?? "")) {
    // assinado, mas não confere: quase sempre a WHATSAPP_APP_SECRET é de outro app ou foi copiada errada
    if (signature) console.warn(JSON.stringify({ event: "wa_webhook", result: "bad_signature", bytes: raw.length }));
    return new Response("Unauthorized", { status: 401 });
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  const events = parseWebhook(body);
  // responde já: a Meta reenvia o aviso se a resposta demora
  if (events.length) after(() => processEvents(events));
  else console.warn(JSON.stringify({ event: "wa_webhook", result: "ignored", ...describeIgnored(body) }));
  return new Response("ok", { status: 200 });
}

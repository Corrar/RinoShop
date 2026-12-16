import { providerEnabled, verifyAppleEvent } from "@/lib/oauth";
import { appleAccountEvent } from "@/lib/social-login";

/**
 * Avisos servidor a servidor do "Entrar com a Apple" (endereço cadastrado no Services ID
 * da Apple): permissão revogada, Apple ID apagado, e-mail oculto ligado/desligado.
 * Só vale o que vem assinado pela Apple para o nosso Services ID.
 */
export async function POST(request: Request) {
  if (!providerEnabled("apple")) return new Response(null, { status: 404 });
  const type = request.headers.get("content-type") ?? "";
  let payload: unknown = null;
  if (type.includes("application/json")) {
    payload = ((await request.json().catch(() => null)) as { payload?: unknown } | null)?.payload;
  } else {
    payload = (await request.formData().catch(() => null))?.get("payload");
  }
  if (typeof payload !== "string" || !payload || payload.length > 8000) return new Response(null, { status: 400 });

  let event;
  try {
    event = await verifyAppleEvent(payload);
  } catch {
    return new Response(null, { status: 400 });
  }
  const result = await appleAccountEvent(event);
  // sem e-mail nem identificador no log: só o tipo e o que foi feito
  console.info(JSON.stringify({ event: "apple_notification", type: event.type, result }));
  return new Response(null, { status: 200 });
}

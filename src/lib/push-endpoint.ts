import { z } from "zod";

/**
 * Endereço de uma inscrição Web Push. O servidor faz uma requisição para esse
 * endereço a cada aviso, então ele não pode ser qualquer URL (seria SSRF: quem
 * tem um pedido faria o servidor chamar o endereço que quisesse). Só valem os
 * serviços de push dos navegadores, em https, porta padrão e sem usuário/senha.
 */
const EXACT_HOSTS = new Set([
  "fcm.googleapis.com", // Chrome, Edge novo, Opera, Samsung
  "android.googleapis.com", // inscrições antigas do Chrome
  "updates.push.services.mozilla.com", // Firefox
  "web.push.apple.com", // Safari (macOS 13+, iOS 16.4+)
]);
const HOST_SUFFIXES = [
  ".push.apple.com",
  ".notify.windows.com", // Edge antigo (WNS)
  ".push.services.mozilla.com",
];

export function isPushEndpoint(raw: unknown): boolean {
  if (typeof raw !== "string" || raw.length > 1000) return false;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  return EXACT_HOSTS.has(host) || HOST_SUFFIXES.some((s) => host.endsWith(s));
}

/** Inscrição recebida do navegador (PushSubscription.toJSON()) */
export const pushSubscriptionSchema = z.object({
  endpoint: z.string().max(1000).refine(isPushEndpoint, "Serviço de push desconhecido."),
  keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }),
});

/** Em quais páginas a CSP deixa o mapa do Google rodar (com as chaves configuradas). Vale no servidor e no navegador */
export const mapsPage = (pathname: string) => pathname === "/motoboy" || pathname.startsWith("/motoboy/") || pathname.startsWith("/pedido/");

/**
 * A política desta aba deixa o Google rodar? Link interno mantém a da primeira página carregada, então o que conta é
 * o endereço dela, não o de agora. false: /api/mapa responde se vale recarregar.
 */
export function mapsReady(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return mapsPage(new URL(performance.getEntriesByType("navigation")[0].name).pathname);
  } catch {
    return false;
  }
}

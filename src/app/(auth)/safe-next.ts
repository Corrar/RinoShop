/** Só aceita caminhos internos ("/x"), nunca URLs externas ("//x", "/\\x") nem as próprias telas de auth */
export function safeNext(raw: unknown): string | null {
  const v = typeof raw === "string" ? raw.trim() : "";
  if (!v || v.length > 512) return null;
  // barra invertida e caracteres de controle (tab, quebra de linha…) viram "//" em alguns navegadores
  if (/[\\\u0000-\u001f\u007f]/.test(v)) return null;
  if (!v.startsWith("/") || v.startsWith("//")) return null;
  // confere de verdade: o destino tem que continuar no mesmo site
  const base = "http://vitraa.local";
  let url: URL;
  try {
    url = new URL(v, base);
  } catch {
    return null;
  }
  if (url.origin !== base) return null;
  const path = url.pathname + url.search + url.hash;
  if (path.startsWith("//")) return null;
  if (url.pathname.startsWith("/entrar") || url.pathname === "/cadastro" || url.pathname.startsWith("/redefinir-senha") || url.pathname === "/esqueci-senha") return null;
  return path;
}

/**
 * Destino pós-login conforme o papel. O link de um pedido ("/pedido/…", como o da estrela do
 * "Como foi?") vale para todos: dono de loja também compra nas outras lojas. O da equipe (/equipe) e o da
 * indicação (/indica) também, e o do QR code de avaliação do balcão (/loja/…/avaliar).
 */
export function destination(role: string, next: string | null) {
  if (next?.startsWith("/pedido/") || next?.startsWith("/indica/") || next === "/equipe" || next?.startsWith("/equipe/") || (next && /^\/loja\/[^/?#]+\/avaliar(\?|$)/.test(next))) return next;
  if (role === "ADMIN") return next?.startsWith("/admin") ? next : "/admin";
  if (role === "MERCHANT") return next?.startsWith("/painel") ? next : "/painel";
  return next ?? "/";
}

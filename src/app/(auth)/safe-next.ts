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
 * "Como foi?"), de um orçamento ou de uma matrícula vale para todos: dono de loja também é cliente das outras. O da equipe
 * (/equipe), o do app do motoboy (/motoboy) e o da indicação (/indica) também, e os dos QR codes do balcão (/loja/…/avaliar e /loja/…/cartao).
 * E, em qualquer tela, o que a pessoa deixou pela metade: salvar uma loja (?favoritar=) ou a sacola (?sacola=).
 */
export function destination(role: string, next: string | null) {
  if (next && (/^\/(pedido|orcamento|matricula|indica|equipe|motoboy)\//.test(next) || next === "/equipe" || next === "/motoboy" || /^\/loja\/[^/?#]+\/(avaliar|cartao)(\?|$)/.test(next) || /[?&](favoritar|sacola)=/.test(next))) return next;
  if (role === "ADMIN") return next?.startsWith("/admin") ? next : "/admin";
  if (role === "MERCHANT") return next?.startsWith("/painel") ? next : "/painel";
  return next ?? "/";
}

/**
 * Tela de entrar que devolve a pessoa a esta mesma tela, com o que vem depois do "?" (o segredo do pedido
 * de quem não tem conta, a busca). Se a tela de entrar fosse recusar o endereço inteiro, vai só a página.
 * No início não leva o "?": é recado de uma vez só (?conta=excluida apareceria de novo, já com a conta nova).
 */
export function loginHref(pathname: string, search = ""): string {
  const here = pathname === "/" ? null : (safeNext(pathname + search) ?? safeNext(pathname));
  return here ? `/entrar?next=${encodeURIComponent(here)}` : "/entrar";
}

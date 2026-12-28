/**
 * Páginas guardadas no aparelho para abrir sem internet. Quem guarda e entrega é o service worker
 * (public/sw.js); aqui ficam as regras do lado da página.
 */

/** O service worker põe em <html data-salvo> a hora (ms) em que a cópia foi guardada */
export function savedCopyAt(value: string | undefined): number | null {
  const at = Number(value);
  return value && Number.isFinite(at) && at > 0 ? at : null;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "às 19:03", "ontem às 19:03" ou "em 25/12", no relógio do aparelho */
export function savedWhen(at: number, now: number): string {
  const d = new Date(at);
  const today = new Date(now);
  const days = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86_400_000);
  const time = `às ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  // relógio do aparelho atrasado: a hora ainda ajuda
  if (days <= 0) return time;
  return days === 1 ? `ontem ${time}` : `em ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
}

/** O que a faixa diz. null = a página é a de agora e há rede */
export function pillText(online: boolean, at: number | null, now: number): string | null {
  if (online && at === null) return null;
  const head = online ? "Internet fraca" : "Sem internet";
  return at === null ? head : `${head} · salvo ${savedWhen(at, now)}`;
}

/** Guardadas uma vez por dia sem a pessoa precisar abrir, para o app abrir mesmo na primeira queda */
/** onde fica anotado quando (localStorage: "conta|cidade@ms") */
export const WARM_KEY = "vitraa:guardado-em";
export const WARM_EVERY_MS = 24 * 60 * 60 * 1000;
/** telas do Perfil com cópia própria (a mesma lista do public/sw.js) */
const PROFILE_PAGES = ["/perfil?aba=dados", "/perfil?aba=enderecos"];
export const warmPaths = (signedIn: boolean) => ["/", "/buscar", "/cupons", "/pedidos", ...(signedIn ? ["/favoritos", "/perfil", ...PROFILE_PAGES] : [])];

/** O endereço que a tela aberta pede para guardar: limpo, e com o ?t= que abre pedido, orçamento e matrícula de quem não tem conta */
export function pageToSave(pathname: string, search: string): string {
  if (PROFILE_PAGES.includes(pathname + search)) return pathname + search;
  const t = /^\/(?:pedido|orcamento|matricula)\//.test(pathname) ? new URLSearchParams(search).get("t") : null;
  return t ? `${pathname}?t=${encodeURIComponent(t)}` : pathname;
}

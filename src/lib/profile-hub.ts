import { phoneDigits } from "@/lib/utils";

/* Regras da tela Perfil: abas, próximo passo e atalhos */

export const PROFILE_TABS = ["voce", "dados", "enderecos", "atividade", "seguranca", "app"] as const;
export type ProfileTab = (typeof PROFILE_TABS)[number];

/** links antigos (?secao=…) continuam abrindo a aba certa */
const LEGACY = new Map<string, ProfileTab>([["dados", "dados"], ["senha", "seguranca"], ["avaliacoes", "atividade"]]);

export function profileTab(sp: Record<string, string | string[] | undefined>): ProfileTab {
  return PROFILE_TABS.find((t) => t === sp.aba) ?? (typeof sp.secao === "string" ? LEGACY.get(sp.secao) : undefined) ?? "voce";
}

export type ProfileStep = { key: "name" | "phone" | "favorite" | "review"; title: string; hint: string; href: string; go: string };

/** Quanto do perfil está pronto e o que pedir agora: um passo por vez, primeiro o que a loja usa no pedido */
export function profileProgress(p: { name: string; phone: string | null; favorites: number; reviews: number; orders: number }): { done: number; total: number; next: ProfileStep | null } {
  const steps: (ProfileStep & { ok: boolean })[] = [
    { key: "name", ok: p.name.trim().split(/\s+/).length >= 2, title: "Coloque seu sobrenome", hint: "A loja sabe de quem é o pedido", href: "/perfil?aba=dados", go: "Colocar" },
    { key: "phone", ok: Boolean(p.phone), title: "Adicione seu WhatsApp", hint: "A loja usa para falar do pedido", href: "/perfil?aba=dados", go: "Adicionar" },
    { key: "favorite", ok: p.favorites > 0, title: "Favorite uma loja", hint: "Toque no coração para guardar", href: "/buscar", go: "Ver lojas" },
    p.orders > 0
      ? { key: "review", ok: p.reviews > 0, title: "Avalie uma compra", hint: "Sua nota ajuda a Região", href: "/pedidos", go: "Avaliar" }
      : { key: "review", ok: p.reviews > 0, title: "Avalie uma loja", hint: "Sua nota ajuda a Região", href: "/buscar", go: "Ver lojas" },
  ];
  const missing = steps.find((s) => !s.ok);
  const next = missing ? { key: missing.key, title: missing.title, hint: missing.hint, href: missing.href, go: missing.go } : null;
  return { done: steps.filter((s) => s.ok).length, total: steps.length, next };
}

const shown = (n: number) => (n > 99 ? "99+" : n > 0 ? String(n) : null);

/** Figuras 3D próprias (scripts/arte). O `?v=` muda junto com a arte, porque o celular guarda /icons */
export const PROFILE_ART = {
  pedidos: "/icons/perfil-pedidos.webp?v=1",
  favoritas: "/icons/atalho-favoritas.webp?v=2",
  avaliacoes: "/icons/perfil-avaliacoes.webp?v=1",
  cupons: "/icons/atalho-cupons.webp?v=2",
  loja: "/icons/categoria-outros.webp?v=1",
  admin: "/icons/perfil-painel.webp?v=1",
} as const;

export function profileShortcuts(n: { orders: number; favorites: number; reviews: number; gifts: number }) {
  return [
    { href: "/pedidos", art: PROFILE_ART.pedidos, label: "Pedidos", count: shown(n.orders) },
    { href: "/favoritos", art: PROFILE_ART.favoritas, label: "Favoritas", count: shown(n.favorites) },
    { href: "/perfil?aba=atividade&por=avaliacoes#avaliacoes", art: PROFILE_ART.avaliacoes, label: "Avaliações", count: shown(n.reviews) },
    { href: "/cupons", art: PROFILE_ART.cupons, label: "Cupons", count: shown(n.gifts) },
  ];
}

/** (18) 99999-0000 */
export function shownPhone(phone: string | null): string {
  const d = phoneDigits(phone);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return d;
}

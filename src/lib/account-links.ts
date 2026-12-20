/**
 * Atalho "Minha loja" (menu da conta, perfil e admin): o lojista sempre vê; o admin só quando a
 * conta dele é dona de uma loja, como a loja de teste criada pelo admin.
 */
export function showsStoreLink(role: string, ownsStore: boolean): boolean {
  return role === "MERCHANT" || (role === "ADMIN" && ownsStore);
}

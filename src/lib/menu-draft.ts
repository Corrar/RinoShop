/** Arrumação do cardápio guardada no rascunho: só seções e ids (nome, foto e situação vêm sempre do banco) */
export type MenuDraft = { section: string; ids: string[] }[];

export const menuToDraft = (groups: { section: string; items: { id: string }[] }[]): MenuDraft =>
  groups.map((g) => ({ section: g.section, ids: g.items.map((i) => i.id) }));

/** Remonta a tela com os produtos do banco na arrumação guardada */
export function menuFromDraft<I extends { id: string }>(current: { section: string; items: I[] }[], saved: MenuDraft): { section: string; items: I[] }[] {
  const byId = new Map(current.flatMap((g) => g.items.map((i) => [i.id, i] as const)));
  return saved.map((g) => ({ section: g.section, items: g.ids.flatMap((id) => byId.get(id) ?? []) }));
}

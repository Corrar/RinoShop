export type RiderTab = "entregas" | "ganhos" | "trabalhos" | "perfil";

/** A aba acesa pelo endereço. Fora das quatro (começar), a barra não aparece: nenhuma delas abriria */
export function riderTab(path: string): RiderTab | null {
  const part = /^\/motoboy\/([^/]+)/.exec(path)?.[1];
  return part === "entregas" || part === "ganhos" || part === "trabalhos" || part === "perfil" ? part : null;
}

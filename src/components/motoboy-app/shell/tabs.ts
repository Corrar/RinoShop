export type RiderTab = "entregas" | "ganhos" | "trabalhos" | "perfil";

/** A aba acesa pelo endereço. Dinheiro e histórico abrem de Ganhos; a ajuda, do Perfil. Fora delas (começar), a barra não aparece: nenhuma abriria */
export function riderTab(path: string): RiderTab | null {
  const part = /^\/motoboy\/([^/]+)/.exec(path)?.[1];
  if (part === "dinheiro" || part === "historico") return "ganhos";
  if (part === "ajuda") return "perfil";
  return part === "entregas" || part === "ganhos" || part === "trabalhos" || part === "perfil" ? part : null;
}

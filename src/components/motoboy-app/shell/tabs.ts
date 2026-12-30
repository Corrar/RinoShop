export type RiderTab = "entregas" | "ganhos" | "trabalhos" | "perfil";

/** Onde o dono vê as mesmas telas com dados inventados (src/app/motoboy/exemplo) */
export const EXAMPLE = "/motoboy/exemplo";
export const isExample = (path: string) => path.startsWith(`${EXAMPLE}/`);

/** A aba acesa pelo endereço. Dinheiro e histórico abrem de Ganhos; a moto e a ajuda, do Perfil. Fora delas (começar), a barra não aparece: nenhuma abriria */
export function riderTab(path: string): RiderTab | null {
  const part = /^\/motoboy\/(?:exemplo\/)?([^/]+)/.exec(path)?.[1];
  if (part === "dinheiro" || part === "historico") return "ganhos";
  if (part === "ajuda" || part === "moto") return "perfil";
  return part === "entregas" || part === "ganhos" || part === "trabalhos" || part === "perfil" ? part : null;
}

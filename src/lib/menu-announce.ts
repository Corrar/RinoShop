/**
 * O que o leitor de tela fala ao organizar produtos pelo teclado. Sem isto o dnd-kit fala em
 * inglês e lê o código interno do produto.
 */

/** prefixo das seções no arrastar (produto usa o próprio id) */
export const SEC = "sec:";
export const secId = (section: string) => `${SEC}${section}`;

type Group = { section: string; items: { id: string; name: string }[] };
type Point = { id: string | number };

export const DRAG_HELP =
  "Para mover, aperte a barra de espaço. Use as setas para cima e para baixo para escolher a posição. Aperte espaço de novo para soltar ou Esc para cancelar.";

export function menuAnnouncements(groups: readonly Group[]) {
  /** nome e posição ("2 de 3") de uma seção ou de um produto dentro da seção dele */
  const spot = (p: Point): { name: string; at: string } | null => {
    const id = String(p.id);
    const s = groups.findIndex((g) => secId(g.section) === id);
    if (s >= 0) return { name: `seção ${groups[s].section}`, at: `posição ${s + 1} de ${groups.length}` };
    for (const g of groups) {
      const i = g.items.findIndex((x) => x.id === id);
      if (i >= 0) return { name: g.items[i].name, at: `posição ${i + 1} de ${g.items.length}` };
    }
    return null;
  };
  const cap = (t: string) => (t.startsWith("seção ") ? `S${t.slice(1)}` : t);

  const start = (active: Point) => {
    const a = spot(active);
    return a ? `Movendo ${a.name}, ${a.at}.` : undefined;
  };

  return {
    onDragStart: ({ active }: { active: Point }) => start(active),
    onDragOver: ({ active, over }: { active: Point; over: Point | null }) => {
      const a = spot(active);
      if (!a) return undefined;
      // logo depois de pegar, o dnd-kit avisa que o item está sobre ele mesmo: a mesma frase não corta a de pegar
      if (over?.id === active.id) return start(active);
      const to = over && spot(over);
      return `${cap(a.name)}, ${to ? to.at : "fora da lista"}.`;
    },
    onDragEnd: ({ active, over }: { active: Point; over: Point | null }) => {
      const a = spot(active);
      if (!a) return undefined;
      return `${cap(a.name)} ficou na ${((over && spot(over)) ?? a).at}.`;
    },
    onDragCancel: ({ active }: { active: Point; over: Point | null }) => {
      const a = spot(active);
      return a ? `Mudança cancelada: ${a.name} continua na ${a.at}.` : undefined;
    },
  };
}

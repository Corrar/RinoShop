"use client";

import type { AgendaBlock } from "@/lib/agenda-board";

export { useWide } from "@/components/agenda/use-wide";

export const TITLE = "text-[18px] font-bold leading-tight tracking-[-0.02em] text-ink";
export const PILL =
  "hit-y relative inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border-[1.5px] border-line-2 bg-card px-3.5 text-[13px] font-semibold text-ink transition-colors hover:border-ink disabled:opacity-50 [&_svg]:size-4";
export const FIELD =
  "h-12 w-full min-w-0 rounded-[14px] border-[1.5px] border-line-2 bg-card px-3 text-[16px] font-normal text-ink outline-none placeholder:text-fg-3 focus:border-ink aria-[invalid=true]:border-danger";

/** bloqueio que ainda está indo para o servidor: não dá para soltar */
export const isNew = (b: Pick<AgendaBlock, "id">) => b.id.startsWith("novo-");
export const ddmm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
/** quem marcou pelo app e o que a loja anotou, juntos */
export const countText = (n: number) => (n === 0 ? "Ninguém marcado" : n === 1 ? "1 marcado" : `${n} marcados`);

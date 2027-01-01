/* Botões em pílula do painel. Fora das janelas ("use client"): de lá, a página do servidor não consegue ler o texto das classes */

// vd-*: só têm efeito dentro do Vitraa Entrega (globals.css)
export const dark =
  "vd-tinta inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-ink px-5 text-[15px] font-semibold text-on-ink transition-[opacity,transform] hover:opacity-90 active:scale-[.98] disabled:opacity-35 [&_svg]:size-[18px]";
export const line =
  "inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-full border-[1.5px] border-ink px-5 text-[15px] font-semibold text-ink transition-[background-color,transform] hover:bg-sunken/60 active:scale-[.98] disabled:opacity-35 [&_svg]:size-[18px]";

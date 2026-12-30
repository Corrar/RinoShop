import { useLayoutEffect, useRef } from "react";

/** Caixa de texto que cresce com o que é escrito. O estilo já faz isso (`GROW`); aqui, só para o navegador que não tem */
export const GROW = "field-sizing-content";
export function useGrow(value: string) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box || CSS.supports("field-sizing", "content")) return;
    box.style.height = "auto";
    // a borda não entra no scrollHeight
    box.style.height = `${box.scrollHeight + box.offsetHeight - box.clientHeight}px`;
  }, [value]);
  return ref;
}

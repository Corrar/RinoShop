"use client";

import { useState } from "react";

/**
 * Campo escondido com o registro como estava quando a tela abriu (openedMark, em lib/opened-mark.ts). Guarda o da
 * abertura mesmo se a página for atualizada por baixo: os outros campos também continuam com os valores antigos.
 * Salvar abre a tela de novo, já com o valor salvo.
 */
export function OpenedMark({ value }: { value?: string }) {
  const [opened] = useState(value);
  return opened ? <input type="hidden" name="opened" value={opened} /> : null;
}

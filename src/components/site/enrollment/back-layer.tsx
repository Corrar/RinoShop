"use client";

import { useBackToClose } from "@/components/ui/use-back-to-close";

/** Um passo aberto dentro da folha: o Voltar do celular desfaz só ele. Um por passo, enquanto o passo está na tela */
export function BackLayer({ onBack, busy }: { onBack: () => void; busy?: boolean }) {
  useBackToClose(true, onBack, { busy });
  return null;
}

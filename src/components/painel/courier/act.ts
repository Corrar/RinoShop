"use client";

import { useState, useTransition } from "react";
import type { ActionResult } from "@/components/painel/action-state";
import { runAction } from "@/lib/safe-action";

/** Um botão de cada vez: `busy` diz qual, a resposta vira aviso, e sem internet nada se perde */
export function useAct() {
  const [pending, start] = useTransition();
  const [name, setName] = useState<string | null>(null);
  return {
    pending,
    busy: pending ? name : null,
    run(key: string, action: () => Promise<ActionResult>, done?: (r: ActionResult) => void) {
      setName(key);
      start(async () => {
        const r = await runAction(action);
        if (r?.ok) done?.(r);
      });
    },
  };
}

"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useMemo, useState } from "react";
import { toast } from "@/components/ui/toast";
import type { ActionState, FormAction } from "./action-state";

type Answer = NonNullable<ActionState>;

/**
 * Uma mensagem por ação. O aviso flutuante sai assim que o servidor responde, e não num efeito: a linha
 * costuma sair da lista junto com a resposta, e o efeito de um botão que sumiu nunca roda. O que aparece
 * na própria tela (`onScreen`) só vira aviso se ela sumir antes de mostrar.
 */
export function createNotice() {
  let here = true;
  let unseen: Answer | null = null;
  const say = (r: Answer) => {
    if (r.message) (r.ok ? toast.success : toast.error)(r.message);
  };
  return {
    wrap:
      (action: FormAction, onScreen: (r: Answer) => boolean, onOk?: () => void): FormAction =>
      async (prev, formData) => {
        const r = await action(prev, formData);
        if (r) {
          if (here && onScreen(r)) unseen = r;
          else say(r);
          if (r.ok && here) onOk?.();
        }
        return r;
      },
    /** a resposta já está na tela */
    seen: () => {
      unseen = null;
    },
    /** entrou na tela; devolve o que fazer ao sair */
    mount: () => {
      here = true;
      return () => {
        here = false;
        if (unseen) say(unseen);
        unseen = null;
      };
    },
  };
}

const errorsOnly = (r: Answer) => !r.ok;

/**
 * useActionState com uma mensagem por ação (createNotice). `onScreen`: o que a tela já mostra (o normal é o
 * erro); fora do componente, para não mudar a cada render. `goTo`: para onde ir quando dá certo
 * (função: o próprio jeito de sair).
 */
export function useNotifiedAction(action: FormAction, { onScreen = errorsOnly, goTo }: { onScreen?: (r: Answer) => boolean; goTo?: string | (() => void) } = {}) {
  const router = useRouter();
  const [notice] = useState(createNotice);
  const notified = useMemo(() => {
    const leave = goTo
      ? () =>
          // depois que o Next aplicar a resposta: navegar antes disso a descartaria
          window.setTimeout(() => {
            if (typeof goTo === "function") return goTo();
            const samePage = new URL(goTo, window.location.href).pathname === window.location.pathname;
            router.replace(goTo, { scroll: !samePage });
          }, 0)
      : undefined;
    return notice.wrap(action, onScreen, leave);
  }, [notice, action, onScreen, goTo, router]);
  const result = useActionState(notified, null);
  const state = result[0];
  useEffect(() => notice.seen(), [notice, state]);
  useEffect(() => notice.mount(), [notice]);
  return result;
}

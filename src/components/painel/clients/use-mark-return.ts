import { useState, useTransition } from "react";
import { changeVisit, saveVisit } from "@/app/painel/agenda/visit-actions";
import { toast } from "@/components/ui/toast";
import type { ReturnSlot } from "@/lib/clients/return-slot";
import { reportActionFailure, runAction } from "@/lib/safe-action";

export type Marked = { clientId: string; slot: string };

/** Marca o horário sugerido num toque, com Desfazer no aviso. `onTaken`: alguém pegou antes, é hora de sugerir outro */
export function useMarkReturn(onTaken: (clientId: string) => void) {
  const [pending, start] = useTransition();
  const [marked, setMarked] = useState<Marked | null>(null);
  function mark(clientId: string, { day, time, minutes, proId, kind }: ReturnSlot) {
    start(async () => {
      try {
        const r = await saveVisit({ clientId, kind: kind ?? "RETURN", day, time, minutes, proId });
        if (!r.ok || !r.id) {
          toast.error(r.message);
          return onTaken(clientId);
        }
        const visit = r.id;
        setMarked({ clientId, slot: `${day}|${time}` });
        toast.success("Consulta marcada.", {
          label: "Desfazer",
          run: async () => {
            if ((await runAction(() => changeVisit(visit, "CANCELLED")))?.ok) setMarked((m) => (m?.clientId === clientId ? null : m));
          },
        });
      } catch (e) {
        reportActionFailure(e);
      }
    });
  }
  return { pending, marked, mark };
}

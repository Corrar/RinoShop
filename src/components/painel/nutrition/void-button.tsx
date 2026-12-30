"use client";

import { voidEntry } from "@/app/painel/pacientes/[id]/avaliar/actions";
import { ActionButton } from "@/components/painel/confirm-button";

const TEXT = {
  avaliação: "Anular esta avaliação? Ela sai das contas, e o link do relatório já enviado para de abrir. Nada é apagado.",
  plano: "Anular este plano? Ele sai do relatório, e o link já enviado para de abrir. Nada é apagado.",
} as const;

/** Lançado por engano: nada é apagado, e dá para desfazer */
export function VoidButton({ clientId, id, voided, what, onDone }: { clientId: string; id: string; voided: boolean; what: keyof typeof TEXT; onDone: () => void }) {
  return (
    <ActionButton
      size="lg"
      className={voided ? "w-full" : "w-full text-danger-deep"}
      confirm={voided ? undefined : TEXT[what]}
      action={async () => {
        const r = await voidEntry(clientId, id, !voided);
        if (r.ok) onDone();
        return r;
      }}
    >
      {voided ? "Desfazer anulação" : `Anular ${what}`}
    </ActionButton>
  );
}

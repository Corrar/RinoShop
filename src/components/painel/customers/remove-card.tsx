"use client";

import { removeCustomer } from "@/app/painel/clientes/actions";
import { ActionButton } from "@/components/painel/confirm-button";

/** Quem tem pedido continua na lista: some só o que foi anotado */
export function RemoveCard({ id }: { id: string }) {
  return (
    <ActionButton confirm="Apagar as anotações e a volta desta pessoa? Não dá para desfazer." className="h-11 justify-self-center text-danger" action={() => removeCustomer(id)}>
      Apagar ficha
    </ActionButton>
  );
}

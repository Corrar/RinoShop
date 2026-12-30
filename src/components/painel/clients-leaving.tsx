import { clientsReady } from "@/lib/clients/secret";

/** Na lista do que sai com a conta: quantas fichas vão embora, com o caminho para guardar uma cópia antes */
export function ClientsLeaving({ count }: { count: number }) {
  if (!count) return null;
  return (
    <li className="font-medium text-ink">
      · {count === 1 ? "Sua ficha de paciente será apagada" : `Suas ${count} fichas de pacientes serão apagadas`}, com consultas e relatórios.{" "}
      {clientsReady() ? (
        <>
          Guarde uma cópia antes.{" "}
          <a href="/painel/pacientes/baixar" download className="hit-y relative underline underline-offset-2">
            Baixar as fichas
          </a>
        </>
      ) : (
        "A cópia não está disponível agora. Fale com o suporte antes de excluir."
      )}
    </li>
  );
}

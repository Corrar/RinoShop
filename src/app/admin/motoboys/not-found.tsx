import { Bike } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/misc";

/** Cadastro apagado pela pessoa, ou caso que já saiu */
export default function NotFound() {
  return (
    <EmptyState
      icon={<Bike />}
      title="Não está mais aqui"
      description="A pessoa pode ter apagado a conta, ou o endereço mudou."
      action={<ButtonLink href="/admin/motoboys" variant="ink" className="!h-11">Ver a fila</ButtonLink>}
    />
  );
}

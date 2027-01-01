import { ListChecks } from "lucide-react";
import { itemsText } from "@/lib/addons";
import { HintLine } from "../catalog/hint";

/** Na lista de itens: quantos podem ser cadastrados de um jeito melhor. Some quando não há nada */
export function ItemCheckNotice({ count, pending }: { count: number; /** itens que a conferência ainda não olhou */ pending: number }) {
  if (!count && !pending) return null;
  return (
    <HintLine icon={<ListChecks aria-hidden />} href="/painel/produtos/conferir" action="Conferir">
      {count ? `${itemsText(count)} ${count === 1 ? "pode ficar melhor" : "podem ficar melhores"}` : `${itemsText(pending)} para conferir`}
    </HintLine>
  );
}

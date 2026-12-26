import Link from "next/link";
import { NotFoundView } from "@/components/site/not-found-view";

/** Vale para a loja que saiu e para a que ainda está em análise: o texto não pode dizer que ela fechou */
export default function StoreNotFound() {
  return (
    <NotFoundView
      tag="Loja não encontrada"
      title="Essa loja não está no ar"
      text={
        <>
          Ela pode ter saído do Vitraa ou mudado de endereço. Que tal procurar outra opção na Região?{" "}
          <span className="mt-1.5 block">
            É a sua loja?{" "}
            <Link href="/painel" className="font-semibold text-ink underline underline-offset-2">
              Veja a situação no painel
            </Link>
          </span>
        </>
      }
      primary={{ href: "/buscar", label: "Ver todas as lojas" }}
    />
  );
}

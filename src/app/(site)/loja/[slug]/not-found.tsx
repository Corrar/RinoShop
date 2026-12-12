import { NotFoundView } from "@/components/site/not-found-view";

export default function StoreNotFound() {
  return (
    <NotFoundView
      tag="Loja não encontrada"
      title="Essa loja fechou as portas por aqui"
      text="Ela pode ter saído do PedeRino ou mudado de endereço. Que tal procurar outra opção na cidade?"
      primary={{ href: "/buscar", label: "Ver todas as lojas" }}
    />
  );
}

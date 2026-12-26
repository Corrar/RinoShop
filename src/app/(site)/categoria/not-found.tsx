import { NotFoundView } from "@/components/site/not-found-view";

export default function CategoryNotFound() {
  return (
    <NotFoundView
      tag="Categoria não encontrada"
      title="Essa categoria não existe mais"
      text="Escolha uma das categorias abaixo ou busque direto pelo que você quer."
      primary={{ href: "/buscar#categorias", label: "Ver categorias" }}
    />
  );
}

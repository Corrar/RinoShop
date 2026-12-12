import { SiteChrome } from "@/components/site/site-chrome";
import { NotFoundView } from "@/components/site/not-found-view";

/** 404 com a moldura do site: busca no topo e barra inferior no celular, para não deixar ninguém sem saída */
export default function NotFound() {
  return (
    <SiteChrome>
      <NotFoundView
        title="Essa página saiu para entrega e não voltou"
        text="O endereço pode ter mudado ou não existe mais. Busque o que você precisa ou siga por um dos caminhos abaixo."
      />
    </SiteChrome>
  );
}

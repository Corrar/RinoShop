import "server-only";
import { revalidatePath } from "./public-cache";
import { alertBackInStockLater } from "./stock-alert";

/** Páginas que mostram os adicionais (painel, equipe e loja). `back` = itens que voltaram a poder ser pedidos: quem tocou em "Avise-me" fica sabendo */
export function addonsChanged(slug: string, back: string[] = []) {
  revalidatePath("/painel/produtos");
  revalidatePath("/painel/produtos/adicionais");
  // o cadastro de cada item mostra os grupos ligados
  revalidatePath("/painel/produtos/[id]", "page");
  revalidatePath("/painel");
  revalidatePath(`/loja/${slug}`);
  revalidatePath(`/equipe/${slug}/produtos`);
  if (back.length) alertBackInStockLater(back);
}

import { notFound } from "next/navigation";
import { storeIsVisible } from "@/lib/queries/public";

/**
 * O layout roda antes do loading.tsx: conferir aqui que a loja existe faz a
 * resposta sair com 404 de verdade (depois que o esqueleto começa a ser enviado,
 * o status já foi como 200).
 */
export default async function StoreLayout({ children, params }: LayoutProps<"/loja/[slug]">) {
  const { slug } = await params;
  if (!(await storeIsVisible(slug))) notFound();
  return children;
}

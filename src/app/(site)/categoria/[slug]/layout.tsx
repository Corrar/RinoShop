import { notFound } from "next/navigation";
import { db } from "@/lib/db";

/** Roda antes do loading.tsx: categoria inexistente responde 404 (não 200 com a tela de "não encontrada") */
export default async function CategoryLayout({ children, params }: LayoutProps<"/categoria/[slug]">) {
  const { slug } = await params;
  const exists = await db.category.findFirst({ where: { slug, active: true }, select: { id: true } });
  if (!exists) notFound();
  return children;
}

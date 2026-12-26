import { notFound } from "next/navigation";
import { vitrineOf } from "@/lib/home-shelves";

/** Endereço que não existe responde 404 de verdade (decidido fora do loading.tsx, que já teria respondido 200) */
export default async function VitrineLayout(props: LayoutProps<"/vitrine/[slug]">) {
  if (!vitrineOf([], (await props.params).slug)) notFound();
  return props.children;
}

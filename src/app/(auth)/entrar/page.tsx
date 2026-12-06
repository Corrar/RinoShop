import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ButtonLink } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth";
import { AuthHero, BusinessCard, OrDivider } from "../auth-hero";
import { LoginForm } from "../auth-forms";
import { destination, safeNext } from "../safe-next";

export const metadata: Metadata = { title: "Entrar" };

export default async function LoginPage(props: PageProps<"/entrar">) {
  const sp = await props.searchParams;
  const next = safeNext(sp.next) ?? undefined;
  const user = await getCurrentUser();
  if (user) redirect(destination(user.role, next ?? null));

  const signupHref = next ? `/cadastro?next=${encodeURIComponent(next)}` : "/cadastro";
  return (
    <>
      <AuthHero
        eyebrow="Que bom te ver"
        title="Entre na sua conta"
        text="Suas lojas favoritas, avaliações e cupons da cidade te esperando."
        emoji="👋"
        sparkA="❤️"
        sparkB="🎟️"
      />
      <LoginForm next={next} />
      <OrDivider label="Novo por aqui?" />
      <ButtonLink href={signupHref} variant="outline" size="lg" className="w-full">
        Criar conta grátis
      </ButtonLink>
      <BusinessCard text="Cadastre seu negócio e apareça pra toda Rinópolis." />
    </>
  );
}

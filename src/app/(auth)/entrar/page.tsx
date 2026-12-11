import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { AuthCard, AuthHero, BusinessCard, SwitchRow } from "../auth-hero";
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
        text="Suas lojas favoritas, pedidos e cupons da cidade te esperando."
      />
      <AuthCard>
        <LoginForm next={next} />
      </AuthCard>
      <SwitchRow text="Novo por aqui?" cta="Criar conta grátis" href={signupHref} />
      <BusinessCard text="Cadastre seu negócio e apareça pra toda Rinópolis." />
    </>
  );
}

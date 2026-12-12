import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { AuthCard, AuthHero, BusinessCard, SwitchRow } from "../auth-hero";
import { SignupForm } from "../auth-forms";
import { safeNext } from "../safe-next";

export const metadata: Metadata = { title: "Criar conta" };

export default async function SignupPage(props: PageProps<"/cadastro">) {
  const sp = await props.searchParams;
  const next = safeNext(sp.next) ?? undefined;
  if (await getCurrentUser()) redirect(next ?? "/");

  const fav = sp.motivo === "favorito";
  const params = new URLSearchParams();
  if (next) params.set("next", next);
  if (fav) params.set("motivo", "favorito");
  const loginHref = params.size ? `/entrar?${params}` : "/entrar";
  return (
    <>
      <AuthHero
        eyebrow="Grátis e rapidinho"
        title={fav ? "Crie sua conta e salve a loja" : "Crie sua conta"}
        text={
          fav
            ? "Leva menos de um minuto. Com a conta, seus favoritos ficam guardados e você volta direto para a loja."
            : "Leva menos de um minuto e já dá para pedir, salvar lojas e usar cupons."
        }
        tags={["Grátis", "Sem cartão", "Sem spam"]}
      />

      <AuthCard>
        <SignupForm next={next} />
        <p className="mt-4 text-center text-[12.5px] leading-snug text-fg-3">
          Ao criar a conta você concorda em usar o PedeRino com respeito aos lojistas e à comunidade.
        </p>
      </AuthCard>
      <SwitchRow text="Já tem conta?" cta="Entrar" href={loginHref} />

      <BusinessCard text="Página própria, cupons e pedidos pelo app." />
    </>
  );
}

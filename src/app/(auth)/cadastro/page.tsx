import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { AuthHero, BusinessCard } from "../auth-hero";
import { SignupForm } from "../auth-forms";
import { safeNext } from "../safe-next";

export const metadata: Metadata = { title: "Criar conta" };

export default async function SignupPage(props: PageProps<"/cadastro">) {
  const sp = await props.searchParams;
  const next = safeNext(sp.next) ?? undefined;
  if (await getCurrentUser()) redirect(next ?? "/");

  const loginHref = next ? `/entrar?next=${encodeURIComponent(next)}` : "/entrar";
  return (
    <>
      <AuthHero
        eyebrow="Grátis e rapidinho"
        title="Crie sua conta"
        text="Sem cartão, sem spam. Leva menos de um minuto."
        emoji="🎁"
        sparkA="✨"
        sparkB="🛍️"
      />

      <SignupForm next={next} />
      <p className="mt-4 text-center text-[12.5px] leading-snug text-fg-3">
        Ao criar a conta você concorda em usar o RinoShop com respeito aos lojistas e à comunidade.
      </p>
      <p className="mt-5 rounded-2xl bg-sunken px-4 py-3.5 text-center text-[14px] text-fg-2">
        Já tem conta?{" "}
        <Link href={loginHref} className="font-semibold text-coral hover:underline">
          Entrar
        </Link>
      </p>

      <BusinessCard text="Página própria, cupons e pedidos no WhatsApp." />
    </>
  );
}

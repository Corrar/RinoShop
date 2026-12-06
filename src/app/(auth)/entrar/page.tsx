import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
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
      <div className="eyebrow mb-3">Bem-vindo de volta</div>
      <h1 className="font-display text-[36px] font-bold tracking-[-0.045em] sm:text-[42px]">Entrar no RinoShop</h1>
      <p className="mb-8 mt-2 text-[14.5px] text-fg-3">
        Salve lojas favoritas, avalie quem te atendeu bem e acompanhe os cupons da cidade.
      </p>
      <LoginForm next={next} />
      <p className="mt-6 text-center text-[14px] text-fg-3">
        Ainda não tem conta?{" "}
        <Link href={signupHref} className="font-semibold text-fg underline-offset-4 hover:underline">
          Cadastre-se grátis
        </Link>
      </p>
      <div className="mt-8 rounded-2xl border-[.5px] border-line-2 bg-card/60 p-4 text-[13px] text-fg-2">
        Tem uma loja ou empresa?{" "}
        <Link href="/cadastro/empresa" className="font-semibold text-coral underline-offset-4 hover:underline">
          Cadastre seu negócio
        </Link>{" "}
        e apareça para toda Rinópolis.
      </div>
    </>
  );
}

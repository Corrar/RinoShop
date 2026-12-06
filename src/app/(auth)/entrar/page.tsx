import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, Store } from "lucide-react";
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
      <h1 className="text-[24px] font-semibold text-ink md:text-[28px]">Entrar</h1>
      <p className="mb-6 mt-1 text-[14px] text-fg-2">
        Salve lojas favoritas, avalie quem te atendeu bem e acompanhe os cupons da cidade.
      </p>
      <LoginForm next={next} />
      <p className="mt-6 text-center text-[14px] text-fg-2">
        Ainda não tem conta?{" "}
        <Link href={signupHref} className="font-semibold text-coral hover:underline">
          Cadastre-se grátis
        </Link>
      </p>
      <Link
        href="/cadastro/empresa"
        className="group mt-8 flex items-center gap-3 rounded-[8px] border border-line-2 p-4 transition-colors hover:bg-sunken"
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-coral-soft text-coral">
          <Store className="size-5" strokeWidth={1.8} />
        </span>
        <span className="grid min-w-0 flex-1 leading-snug">
          <b className="text-[14px] font-medium text-ink">Tem uma loja ou empresa?</b>
          <span className="text-[13px] text-fg-2">Cadastre seu negócio e apareça para toda Rinópolis.</span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-coral transition-transform group-hover:translate-x-0.5" />
      </Link>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight, Store } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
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
      <div className="eyebrow mb-3">Conta de cliente · grátis</div>
      <h1 className="font-display text-[36px] font-bold tracking-[-0.045em] sm:text-[42px]">Criar sua conta</h1>
      <p className="mb-8 mt-2 text-[14.5px] text-fg-3">Leva 20 segundos. Sem cartão, sem spam.</p>

      <Link
        href="/cadastro/empresa"
        className="group mb-7 flex items-center gap-3 rounded-[22px] bg-amber p-4 text-ink shadow-vivid transition-transform duration-300 ease-spring hover:-translate-y-0.5"
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-white/45">
          <Store className="size-5" />
        </span>
        <span className="grid flex-1 leading-tight">
          <b className="text-[14.5px] font-semibold">Tem uma loja ou empresa? Cadastre seu negócio</b>
          <span className="text-[12.5px] opacity-70">Página própria, cupons e WhatsApp direto</span>
        </span>
        <ArrowUpRight className="size-5 shrink-0 transition-transform duration-300 ease-spring group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
      </Link>

      <SignupForm next={next} />
      <p className="mt-6 text-center text-[14px] text-fg-3">
        Já tem conta?{" "}
        <Link href={loginHref} className="font-semibold text-fg underline-offset-4 hover:underline">
          Entrar
        </Link>
      </p>
      <p className="mt-4 text-center text-[12px] text-fg-3">
        Ao criar a conta você concorda em usar o RinoShop com respeito aos lojistas e à comunidade.
      </p>
    </>
  );
}

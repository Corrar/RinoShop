import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, Store } from "lucide-react";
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
      <h1 className="text-[24px] font-semibold text-ink md:text-[28px]">Criar sua conta</h1>
      <p className="mb-6 mt-1 text-[14px] text-fg-2">Grátis e rapidinho. Sem cartão, sem spam.</p>

      <SignupForm next={next} />
      <p className="mt-6 text-center text-[14px] text-fg-2">
        Já tem conta?{" "}
        <Link href={loginHref} className="font-semibold text-coral hover:underline">
          Entrar
        </Link>
      </p>
      <p className="mt-3 text-center text-[12.5px] text-fg-3">
        Ao criar a conta você concorda em usar o RinoShop com respeito aos lojistas e à comunidade.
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
          <span className="text-[13px] text-fg-2">Página própria, cupons e pedidos no WhatsApp.</span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-coral transition-transform group-hover:translate-x-0.5" />
      </Link>
    </>
  );
}

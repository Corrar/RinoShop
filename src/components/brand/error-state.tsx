"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";
import { Emoji } from "./emoji";
import { reportClientError } from "@/lib/report-error";

/** o botão leva para a própria página que falhou: o link não troca de endereço, e o erro ficava na tela */
export const alreadyThere = (homeHref: string, pathname: string) => homeHref === pathname;

/**
 * Tela de erro amigável (usada pelos error.tsx). Nunca mostra detalhes técnicos —
 * só um código curto para o suporte achar o erro nos logs do servidor.
 */
export function ErrorState({
  error,
  retry,
  homeHref = "/",
  homeLabel = "Ir para o início",
}: {
  error: unknown;
  retry: () => void;
  homeHref?: string;
  homeLabel?: string;
}) {
  const [trying, setTrying] = useState(false);
  const digest = error instanceof Error && "digest" in error ? String((error as { digest?: string }).digest ?? "") : "";
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;

  useEffect(() => {
    console.error(error);
    reportClientError(error);
  }, [error]);

  return (
    <div role="alert" className="mx-auto grid max-w-md justify-items-center gap-2 px-6 py-20 text-center">
      <div className="relative mb-3 grid size-[112px] place-items-center">
        <span aria-hidden className="absolute inset-0 rounded-full bg-sunken" />
        <Emoji char={offline ? "📱" : "🛵"} className="relative text-[56px] drop-shadow-[0_8px_10px_rgb(0_0_0/.12)]" />
        <Emoji char="💬" className="absolute -right-2 -top-1 rotate-[12deg] text-[28px]" />
      </div>
      <h1 className="text-[20px] font-semibold text-ink">
        {offline ? "Você está sem internet" : "Ops, algo deu errado por aqui"}
      </h1>
      <p className="text-[14px] leading-relaxed text-fg-2">
        {offline
          ? "Confira sua conexão e tente de novo."
          : "Já registramos o problema. Tente de novo — na maioria das vezes resolve na hora."}
      </p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button
          type="button"
          onClick={() => {
            setTrying(true);
            retry();
            setTimeout(() => setTrying(false), 1500);
          }}
          disabled={trying}
          className="inline-flex h-11 items-center gap-2 rounded-full bg-coral px-5 text-[14px] font-semibold text-white transition-[filter] hover:brightness-95 disabled:opacity-70"
        >
          <RotateCcw className={trying ? "size-4 animate-spin" : "size-4"} /> Tentar de novo
        </button>
        <Link
          href={homeHref}
          onClick={(e) => {
            if (!alreadyThere(homeHref, window.location.pathname)) return;
            e.preventDefault();
            // sem internet, recarregar trocaria este aviso pela tela do navegador
            if (navigator.onLine === false) retry();
            else window.location.reload();
          }}
          className="inline-flex h-11 items-center rounded-[8px] px-5 text-[14px] font-semibold text-coral transition-colors hover:bg-coral-soft"
        >
          {homeLabel}
        </Link>
      </div>
      {digest && <p className="mt-4 text-[11.5px] text-fg-3">Código do erro: {digest}</p>}
    </div>
  );
}

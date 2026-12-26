"use client";

import Link from "next/link";
import { useSyncExternalStore, type ReactNode } from "react";
import { Mail } from "lucide-react";
import type { Provider } from "@/lib/oauth";
import { cn } from "@/lib/utils";
import { useInAppBrowser } from "@/lib/in-app-browser";
import { InAppNote } from "./in-app-note";
import { AppleLogo, GoogleLogo } from "./social-links";

type Method = Provider | "email";

/** Lembra neste aparelho o último jeito de entrar, para marcar o botão com "Último usado" */
const KEY = "vitraa:auth-last";
const METHODS: readonly Method[] = ["apple", "google", "email"];

function readLast(): Method | null {
  try {
    const v = localStorage.getItem(KEY);
    return METHODS.includes(v as Method) ? (v as Method) : null;
  } catch {
    return null;
  }
}

function remember(m: Method) {
  try {
    localStorage.setItem(KEY, m);
  } catch {
    /* modo privado: só não marca da próxima vez */
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

const pill =
  "press relative flex h-12 w-full items-center justify-center gap-2.5 rounded-full text-[15px] lg:h-14 lg:text-[16.5px] font-semibold tracking-[-0.01em] transition-colors";
/** no computador a pilha fica na coluna branca: os botões brancos ganham contorno */
const onWhite = "lg:ring-[1.5px] lg:ring-inset lg:ring-line-2 lg:hover:bg-bg";

/**
 * Pilha de botões da tela de boas-vindas (como no app da referência): Apple e Google
 * brancos, e-mail em tinta (o botão principal do app). Apple e Google seguem as regras de marca das duas
 * empresas (botão branco com o logotipo original). Dentro do Instagram ou do Facebook, o e-mail vem primeiro.
 */
export function AuthChoices({
  providers,
  next,
  emailHref,
  emailLabel = "Continuar com e-mail",
}: {
  providers: Provider[];
  next?: string;
  emailHref: string;
  emailLabel?: string;
}) {
  const last = useSyncExternalStore(subscribe, readLast, () => null);
  const inApp = useInAppBrowser();
  const href = (p: Provider) => `/api/auth/${p}${next ? `?next=${encodeURIComponent(next)}` : ""}`;

  const email = (
    <Link
      href={emailHref}
      onClick={() => remember("email")}
      className={cn(pill, "bg-ink text-on-ink hover:bg-black")}
    >
      <Mail className="size-[17px] lg:size-[19px]" strokeWidth={2} />
      {emailLabel}
      {last === "email" && <LastUsed light />}
    </Link>
  );

  return (
    <div className="grid gap-2.5 lg:gap-3">
      {inApp && email}
      {providers.includes("apple") && (
        <a href={href("apple")} onClick={() => remember("apple")} className={cn(pill, "bg-white text-black hover:bg-white/90", onWhite)}>
          <AppleLogo className="size-[18px] -translate-y-px lg:size-5" />
          Continuar com a Apple
          {last === "apple" && <LastUsed />}
        </a>
      )}
      {providers.includes("google") && (
        <a href={href("google")} onClick={() => remember("google")} className={cn(pill, "bg-white text-[#1f1f1f] hover:bg-white/90", onWhite)}>
          <GoogleLogo className="size-[17px] lg:size-[19px]" />
          Continuar com o Google
          {last === "google" && <LastUsed />}
        </a>
      )}
      {inApp ? providers.includes("google") && <InAppNote app={inApp} className="mx-auto max-w-[340px] text-center text-ink lg:max-w-none lg:text-left lg:text-fg-2" /> : email}
    </div>
  );
}

/** Selo pendurado na borda do botão, como na referência */
function LastUsed({ light = false }: { light?: boolean }): ReactNode {
  return (
    <span
      className={cn(
        "pop-in pointer-events-none absolute -top-2 right-5 inline-flex h-5 items-center rounded-full px-2 text-[10.5px] font-semibold tracking-[-0.005em] ring-2 lg:-top-2.5 lg:h-[22px] lg:px-2.5 lg:text-[11.5px] lg:ring-[3px] ring-brand lg:ring-white",
        light ? "bg-white text-ink" : "bg-ink text-on-ink",
      )}
    >
      Último usado
    </span>
  );
}

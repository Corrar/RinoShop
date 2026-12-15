"use client";

import Link from "next/link";
import { useSyncExternalStore, type ReactNode } from "react";
import { Mail } from "lucide-react";
import type { Provider } from "@/lib/oauth";
import { cn } from "@/lib/utils";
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
  "press relative flex h-14 w-full items-center justify-center gap-2.5 rounded-full text-[16.5px] font-semibold tracking-[-0.01em] transition-colors";

/**
 * Pilha de botões da tela de boas-vindas (como no app da referência): Apple e Google
 * brancos, e-mail em cinza-grafite. Apple e Google seguem as regras de marca das duas
 * empresas para fundo escuro (botão branco com o logotipo original).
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
  const href = (p: Provider) => `/api/auth/${p}${next ? `?next=${encodeURIComponent(next)}` : ""}`;

  return (
    <div className="grid gap-3">
      {providers.includes("apple") && (
        <a href={href("apple")} onClick={() => remember("apple")} className={cn(pill, "bg-white text-black hover:bg-white/90")}>
          <AppleLogo className="size-5 -translate-y-px" />
          Continuar com a Apple
          {last === "apple" && <LastUsed />}
        </a>
      )}
      {providers.includes("google") && (
        <a href={href("google")} onClick={() => remember("google")} className={cn(pill, "bg-white text-[#1f1f1f] hover:bg-white/90")}>
          <GoogleLogo className="size-[19px]" />
          Continuar com o Google
          {last === "google" && <LastUsed />}
        </a>
      )}
      <Link
        href={emailHref}
        onClick={() => remember("email")}
        className={cn(pill, "bg-[#2a2a28] text-white hover:bg-[#33332f]")}
      >
        <Mail className="size-[19px] text-white/70" strokeWidth={2} />
        {emailLabel}
        {last === "email" && <LastUsed light />}
      </Link>
    </div>
  );
}

/** Selo escuro pendurado na borda do botão, como na referência */
function LastUsed({ light = false }: { light?: boolean }): ReactNode {
  return (
    <span
      className={cn(
        "pop-in pointer-events-none absolute -top-2.5 right-5 inline-flex h-[22px] items-center rounded-full px-2.5 text-[11.5px] font-semibold tracking-[-0.005em] ring-[3px] ring-ink",
        light ? "bg-white text-ink" : "bg-[#2a2a28] text-white",
      )}
    >
      Último usado
    </span>
  );
}

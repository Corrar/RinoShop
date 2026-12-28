"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ComponentProps } from "react";
import { stepsBackInApp } from "@/lib/nav-history";

/**
 * "Voltar" que usa o histórico quando a pessoa veio de outra página do Vitraa:
 * a página anterior volta na hora, com a rolagem onde estava. Aberto direto
 * (link de fora), leva para `href`.
 * `exact`: o nome da seta diz para onde vai, então o histórico só serve quando leva a `href`.
 */
export function BackLink({ href, exact, onClick, ...props }: ComponentProps<typeof Link> & { href: string; exact?: boolean }) {
  const router = useRouter();
  return (
    <Link
      href={href}
      {...props}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        const steps = stepsBackInApp(exact ? href : undefined);
        if (!steps) return;
        e.preventDefault();
        if (steps > 1) window.history.go(-steps);
        else router.back();
      }}
    />
  );
}

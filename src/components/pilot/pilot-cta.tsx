"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDown, Ticket } from "lucide-react";
import { cn } from "@/lib/utils";

/** rola suave até o formulário (#cadastro) e leva o foco ao título do passo */
function goToForm(e: React.MouseEvent) {
  const form = document.getElementById("cadastro");
  if (!form) return;
  e.preventDefault();
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  form.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  // foco no título (sem abrir o teclado no celular): leitor de tela anuncia o passo
  const title = form.querySelector<HTMLElement>("section:not(.hidden) h2");
  if (title) {
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
  }
}

/**
 * "Garantir minha vaga": botão logo abaixo das condições do hero e, no celular,
 * uma barra fixa que aparece enquanto nem o botão nem o formulário estão na tela.
 */
export function PilotCta({ seat }: { seat: string }) {
  const inline = useRef<HTMLAnchorElement>(null);
  const [inlineSeen, setInlineSeen] = useState(true);
  const [formSeen, setFormSeen] = useState(false);

  useEffect(() => {
    const form = document.getElementById("cadastro");
    if (!inline.current || !form) return;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.target === inline.current) setInlineSeen(e.isIntersecting);
        else setFormSeen(e.isIntersecting);
      }
    });
    io.observe(inline.current);
    io.observe(form);
    return () => io.disconnect();
  }, []);

  const showBar = !inlineSeen && !formSeen;

  return (
    <>
      <a
        ref={inline}
        href="#cadastro"
        onClick={goToForm}
        className="mt-6 inline-flex h-[52px] w-full items-center justify-center gap-2.5 rounded-full bg-coral px-7 text-[16px] font-semibold text-white shadow-[0_14px_30px_-12px_rgb(235_59_37/.75)] transition-[filter,transform] hover:brightness-105 active:scale-[.98] sm:w-auto"
      >
        <Ticket className="size-[18px]" strokeWidth={2.2} />
        Garantir minha vaga
        <ArrowDown className="size-4 opacity-80" strokeWidth={2.4} />
      </a>
      <div
        aria-hidden={!showBar}
        className={cn(
          "fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 transition-[transform,opacity] duration-300 ease-soft lg:hidden",
          showBar ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-full opacity-0",
        )}
      >
        <a
          href="#cadastro"
          onClick={goToForm}
          tabIndex={showBar ? 0 : -1}
          className="mx-auto flex h-14 max-w-[520px] items-center gap-3 rounded-full bg-ink pl-2 pr-5 text-white shadow-[0_18px_40px_-14px_rgb(0_0_0/.55)] active:scale-[.99]"
        >
          <span className="grid h-10 shrink-0 place-items-center rounded-full bg-coral px-3 text-[13px] font-bold tabular-nums">nº {seat}</span>
          <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">Garantir minha vaga</span>
          <ArrowDown className="size-[18px] shrink-0 text-[#ff8a70]" strokeWidth={2.4} />
        </a>
      </div>
    </>
  );
}

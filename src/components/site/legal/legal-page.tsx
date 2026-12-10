import type { ReactNode } from "react";

/** Layout simples e legível para páginas de texto (termos, privacidade) */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <article className="mx-auto max-w-[720px] px-4 pb-12 pt-6 sm:px-6 md:pt-10">
      <h1 className="text-[28px] font-semibold tracking-[-0.03em] text-ink md:text-[36px]">{title}</h1>
      <p className="mt-1 text-[13px] text-fg-3">Atualizado em {updated}</p>
      <div className="legal mt-8 grid gap-5 text-[15px] leading-relaxed text-fg [&_h2]:mt-4 [&_h2]:text-[18px] [&_h2]:font-semibold [&_h2]:text-ink [&_li]:ml-5 [&_li]:list-disc [&_ul]:grid [&_ul]:gap-1.5">
        {children}
      </div>
    </article>
  );
}

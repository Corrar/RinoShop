"use client";

import { useEffect, useState } from "react";
import { ChevronRight, Store } from "lucide-react";
import { readSavedPages, savedLinks } from "./saved-pages";

/** O que dá para abrir mesmo sem internet. São links comuns: quem entrega a página é o service worker */
export function SavedPages() {
  const [links, setLinks] = useState<ReturnType<typeof savedLinks> | null>(null);
  useEffect(() => {
    readSavedPages().then((p) => setLinks(savedLinks(p)), () => {});
  }, []);
  if (!links || links.main.length + links.stores.length === 0) return null;
  return (
    <section className="mt-9 w-full text-left" aria-labelledby="salvo">
      <h2 id="salvo" className="text-[15px] font-semibold text-ink">Dá para abrir agora</h2>
      <p className="mt-0.5 text-[13px] text-fg-2">Salvo neste aparelho nas suas últimas visitas.</p>
      {links.main.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {links.main.map((l) => (
            <a key={l.href} href={l.href} className="press inline-flex h-10 items-center rounded-full bg-sunken px-4 text-[13.5px] font-medium text-ink">
              {l.label}
            </a>
          ))}
        </div>
      )}
      {links.stores.length > 0 && (
        <ul className="mt-3 divide-y divide-line">
          {links.stores.map((l) => (
            <li key={l.href}>
              <a href={l.href} className="flex min-h-12 items-center gap-3 py-2 text-[14.5px] font-medium text-ink">
                <Store className="size-[18px] shrink-0 text-fg-3" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{l.label}</span>
                <ChevronRight className="size-4 shrink-0 text-fg-3" aria-hidden />
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

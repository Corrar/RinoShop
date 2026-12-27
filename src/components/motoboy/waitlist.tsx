"use client";

import { useState } from "react";
import Link from "next/link";
import { BellRing, Check } from "lucide-react";
import { waitlistAction } from "@/app/(site)/motoboys/actions";
import { SSelect } from "./signup-kit";
import { card, inkButton } from "./ui";
import { useAct } from "./use-act";

/** "A rede ainda não abriu na sua cidade. Quer um aviso?" */
export function Waitlist({ title, text, cities, city, loginHref }: { title: string; text?: string; cities: { slug: string; name: string }[]; city: string; loginHref: string | null }) {
  const { busy, act } = useAct();
  const [slug, setSlug] = useState(city);
  const [done, setDone] = useState(false);
  const name = cities.find((c) => c.slug === slug)?.name;
  return (
    <section className={`${card} grid grid-cols-[minmax(0,1fr)] gap-3`}>
      <div>
        <h2 className="text-[17px] font-bold leading-tight tracking-[-0.02em] text-ink sm:text-[20px]">{title}</h2>
        {text && <p className="mt-1 text-[13px] leading-snug text-fg-2">{text}</p>}
      </div>
      {done ? (
        <p role="status" className="flex items-center gap-2 text-[14px] font-semibold text-mint-deep">
          <Check className="size-4" strokeWidth={3} aria-hidden /> A gente te avisa quando abrir em {name}.
        </p>
      ) : loginHref ? (
        <Link href={loginHref} className={inkButton}>
          Entrar para receber o aviso
        </Link>
      ) : (
        <>
          <label className="sr-only" htmlFor="aviso-cidade">
            Cidade
          </label>
          <SSelect id="aviso-cidade" value={slug} onChange={(e) => setSlug(e.target.value)}>
            {cities.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </SSelect>
          <button type="button" disabled={busy} onClick={() => act(async () => ({ ...(await waitlistAction(slug)), message: undefined }), () => setDone(true))} className={inkButton}>
            <BellRing className="size-4" aria-hidden /> Quero um aviso
          </button>
        </>
      )}
    </section>
  );
}

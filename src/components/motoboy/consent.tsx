"use client";

import { AI_CHECK_TEXT, PERSON_CHECK_TEXT } from "@/lib/legal";
import { Tick } from "./sheets";

/** Antes de mandar documento: quem lê, e como pedir uma pessoa */
export function Consent({ byPerson, checked, error, own, short, onChange }: { byPerson?: boolean; checked: boolean; /** cartão próprio, fora de outro cartão */ own?: boolean; /** depois de marcada, fica só a caixa: o texto já foi lido e o caminho seguinte aparece */ short?: boolean; error?: string; onChange: (on: boolean) => void }) {
  return (
    <div className={own ? "rounded-[22px] bg-card px-4 pb-1.5 shadow-float" + (short && checked ? " pt-1.5" : " pt-3.5") : "rounded-[18px] bg-sunken px-3.5 pb-1 pt-3"}>
      {!(short && checked) && (
      <p className="text-[13px] leading-snug text-fg">
        {byPerson ? PERSON_CHECK_TEXT : AI_CHECK_TEXT}{" "}
        <a href="/privacidade#motoboys" target="_blank" className="font-semibold text-ink underline underline-offset-2">
          Ver a privacidade
        </a>
      </p>
      )}
      <div className={short && checked ? undefined : "mt-1.5 border-t border-line pt-1"}>
        <Tick name="documents" checked={checked} onChange={onChange} error={error}>
          <b className="font-semibold text-ink">Autorizo a conferência</b>
        </Tick>
      </div>
    </div>
  );
}

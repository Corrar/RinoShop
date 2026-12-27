"use client";

import { useSyncExternalStore } from "react";
import { ChevronDown, MapPin } from "lucide-react";
import { cn } from "@/lib/utils";

const noop = () => () => {};

/** Como fazer o cartão aparecer perto da loja. Só no Android: é a Carteira do Google que avisa. */
export function NearbyHint({ className }: { className?: string }) {
  const android = useSyncExternalStore(noop, () => /Android/i.test(navigator.userAgent), () => false);
  if (!android) return null;
  return (
    <details className={cn("group rounded-[18px] bg-sunken px-3.5 py-3 sm:px-4 text-left text-[12.5px] sm:text-[13px] leading-snug text-fg-2", className)}>
      <summary className="-my-3 flex cursor-pointer list-none items-center gap-2.5 py-3 [&::-webkit-details-marker]:hidden">
        <MapPin className="size-4 sm:size-[18px] shrink-0 text-coral" />
        <span className="min-w-0 flex-1">
          <b className="font-semibold text-ink">Passou perto da loja?</b> O cartão pode aparecer na tela do celular.
        </span>
        <ChevronDown className="size-4 shrink-0 transition-transform group-open:rotate-180" />
      </summary>
      <ol className="mt-3 grid list-decimal gap-1.5 pl-5">
        <li>Guarde o cartão na Carteira do Google.</li>
        <li>
          No celular, abra <b className="font-medium text-ink">Configurações › Apps › Carteira do Google › Permissões › Localização</b>.
        </li>
        <li>
          Escolha <b className="font-medium text-ink">Permitir o tempo todo</b> e deixe <b className="font-medium text-ink">Local exato</b> ligado.
        </li>
        <li>Deixe as notificações da Carteira ligadas.</li>
      </ol>
      <p className="mt-2.5">Quem confere se você está perto é o Google. O Vitraa e a loja não recebem sua localização.</p>
    </details>
  );
}

import { Smartphone } from "lucide-react";
import { cn } from "@/lib/utils";
import { SURFACE } from "./surface";

/**
 * Aviso neutro do modo app Android: contratar ou pagar plano/destaque não fica disponível
 * dentro do app da Play Store. Sem link e sem instrução para pagar por fora (regra da Play).
 */
export const APP_UNAVAILABLE_TITLE = "Contratação indisponível no app";

export function AppUnavailable({ what, className }: { what: string; className?: string }) {
  return (
    <section className={cn(SURFACE, "flex items-start gap-4 p-5 sm:p-7", className)} role="note">
      <span className="grid size-11 shrink-0 place-items-center rounded-full border-[1.5px] border-ink text-ink">
        <Smartphone className="size-[18px]" />
      </span>
      <div className="min-w-0">
        <h2 className="text-[17px] font-semibold leading-tight tracking-[-0.01em] text-ink">{APP_UNAVAILABLE_TITLE}</h2>
        <p className="mt-1 text-[14px] leading-snug text-fg-2">
          Por aqui você acompanha {what} normalmente. Contratar ou pagar não está disponível neste aplicativo.
        </p>
      </div>
    </section>
  );
}

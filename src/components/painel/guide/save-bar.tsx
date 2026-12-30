import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { itemsText } from "@/lib/addons";
import { cn } from "@/lib/utils";
import { ProblemNote, Thinking, quietOnPage, type Problem } from "./parts";

/** A barra do pé: colocar na loja, a espera de quando refaz e o que não deu certo. Sempre à vista, em qualquer ponto da tela */
export function SaveBar({ count, some = true, unsent = false, waiting, saving, problem, wrong, onSave, onCancel, onRetry, onClose }: { count: number; /** há item para colocar nesta sugestão */ some?: boolean; /** respondeu uma pergunta e ela ainda não valeu: o botão usa a resposta */ unsent?: boolean; waiting: boolean; saving: boolean; /** a sugestão nova não veio */ problem: Problem | null; /** o que impediu de gravar */ wrong?: string | null; onSave: () => void; onCancel: () => void; onRetry: () => void; onClose: () => void }) {
  return (
    <div
      data-save-bar
      className={cn(
        "sticky bottom-[calc(72px+env(safe-area-inset-bottom))] z-20 grid grid-cols-[minmax(0,1fr)] gap-2 rounded-[28px] bg-card p-2.5 shadow-pop ring-1 ring-line lg:bottom-4",
        // celular deitado: com a barra de baixo, ela cobria metade da tela. Com algo a dizer, continua à vista
        !waiting && !problem && !wrong && "[@media(max-height:480px)]:static",
      )}
    >
      {waiting ? (
        <div className="flex items-center justify-between gap-3 pl-3">
          <Thinking className="text-[15px]" />
          <button type="button" onClick={onCancel} className={cn(quietOnPage, "shrink-0")}>
            Cancelar
          </button>
        </div>
      ) : (
        <>
          {problem && <ProblemNote problem={problem} onRetry={onRetry} onClose={onClose} />}
          {wrong && (
            <p role="alert" className="px-2.5 pt-1 text-[14px] font-medium leading-snug text-danger-deep [overflow-wrap:anywhere]">
              {wrong}
            </p>
          )}
          {some && (
            <Button type="button" size="lg" disabled={saving || (!count && !unsent)} onClick={onSave} className="w-full font-semibold">
              {saving && <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden />}
              {saving ? "Colocando na loja" : unsent ? "Usar a resposta e conferir" : count ? `Colocar ${itemsText(count)} na loja` : "Marque o que quer colocar"}
            </Button>
          )}
        </>
      )}
    </div>
  );
}

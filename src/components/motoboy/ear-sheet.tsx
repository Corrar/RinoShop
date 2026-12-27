import { cn } from "@/lib/utils";
import { Learn } from "./learn";
import { textButton } from "./ui";

/** Linha de texto de mentira do desenho */
const Line = ({ className }: { className?: string }) => <span className={cn("block h-1.5 rounded-full bg-line-2", className)} />;

/** "O que é EAR?": onde procurar na CNH, com um desenho. Não imita o documento de verdade */
export function EarSheet({ label, className }: { label: string; className?: string }) {
  return (
    <Learn title="O que é EAR?" label={label} className={className ?? textButton}>
      <div aria-hidden className="rounded-[18px] bg-sunken p-4">
        <div className="mx-auto max-w-[280px] rounded-[14px] bg-card p-3 shadow-float">
          <div className="flex gap-3">
            <span className="grid h-[76px] w-[58px] shrink-0 place-items-end justify-center overflow-hidden rounded-[8px] bg-raised">
              <span className="grid justify-items-center gap-1">
                <span className="size-6 rounded-full bg-fg-3/45" />
                <span className="h-5 w-11 rounded-t-full bg-fg-3/45" />
              </span>
            </span>
            <span className="grid flex-1 content-between py-1">
              <Line className="w-4/5" />
              <Line />
              <Line className="w-3/5" />
              <Line className="w-2/3" />
            </span>
          </div>
          <div className="mt-3 rounded-[10px] border-2 border-brand px-2.5 py-2">
            <span className="block text-[10px] font-semibold uppercase tracking-[0.06em] text-fg-2">Observações</span>
            <span className="block text-[20px] font-bold leading-tight tracking-[0.02em] text-ink">EAR</span>
          </div>
        </div>
      </div>
      <p>É a observação de quem trabalha dirigindo: exerce atividade remunerada. A lei pede para quem faz entregas.</p>
      <p>
        Procure o campo <b className="font-semibold text-ink">Observações</b> da sua CNH, no papel ou no app da CNH.
      </p>
      <p>Não tem? Peça a inclusão no Detran e volte aqui.</p>
    </Learn>
  );
}

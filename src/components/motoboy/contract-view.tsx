import { FileWarning } from "lucide-react";
import { cn } from "@/lib/utils";
import { ContractPrint } from "./contract-print";

const DRAFT = "Minuta para revisão. Ainda não vale como contrato.";

/** Título da cláusula em negrito: vai até o primeiro ponto, se ele vier logo; senão, só o número */
function headOf(line: string): [string, string] {
  const m = /^\d+\. (?:[^.\n]{1,32}\.)?/.exec(line);
  return m ? [m[0], line.slice(m[0].length)] : ["", line];
}

/**
 * Contrato inteiro, igual para a loja e para o motoboy. O texto aparece palavra por palavra como foi aceito; aqui só se
 * escolhe o tamanho da letra. `draft`: o aviso de minuta (ContractView.notice). `code`: só depois de fechado.
 * `bare`: dentro de uma janela, sem cartão e sem o botão de imprimir. Na impressão sai só esta folha
 * (`print-poster` em globals.css).
 */
export function ContractView({ text, code, draft, bare, className }: { text: string; code: string | null; draft: string | boolean | null; bare?: boolean; className?: string }) {
  const [head = "", ...blocks] = text.split("\n\n");
  const [title, model] = head.split("\n");
  const notice = draft === true ? DRAFT : draft || null;
  return (
    <div className={cn("grid grid-cols-[minmax(0,1fr)] gap-3 sm:gap-4", className)}>
      <article
        className={cn(
          "min-w-0 text-[14px] leading-[1.55] text-fg [overflow-wrap:anywhere]",
          !bare && "print-poster rounded-[20px] bg-card p-4 shadow-float sm:rounded-[26px] sm:p-7 sm:text-[15px] print:bg-white print:p-[9mm]! print:text-[11pt] print:text-black",
        )}
      >
        {notice && (
          <p className="mb-4 flex items-start gap-2 rounded-[14px] bg-amber-soft px-3 py-2.5 text-[13px] font-semibold leading-snug text-amber-deep print:border print:border-black print:bg-white print:text-black">
            <FileWarning className="mt-px size-4 shrink-0" aria-hidden />
            {notice}
          </p>
        )}
        <h2 className="text-balance text-[18px] font-bold leading-tight tracking-[-0.02em] text-ink sm:text-[22px] print:text-black">{title}</h2>
        {model && <p className="mt-1 text-[12.5px] text-fg-2 print:text-black">{model}</p>}
        <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3.5 print:block">
          {blocks.map((block, i) => {
            const [first, ...rest] = block.split("\n");
            const [bold, after] = headOf(first);
            return (
              <div key={i} className={cn("min-w-0 print:mb-[3.2mm]", i === 0 && "rounded-[16px] bg-sunken/70 p-3 print:bg-white print:p-0")}>
                <p>
                  {bold && <b className="font-semibold text-ink print:text-black">{bold}</b>}
                  {after}
                </p>
                {rest.map((line, n) => (
                  <p key={n} className={cn("mt-1", /^[a-h]\) /.test(line) && "pl-5 -indent-5")}>
                    {line}
                  </p>
                ))}
              </div>
            );
          })}
        </div>
        {code && (
          <p className="mt-5 border-t border-line pt-3 text-[12px] leading-snug text-fg-2 print:border-black print:text-black">
            Código deste contrato
            <span className="mt-0.5 block break-all font-mono text-[11.5px] text-fg print:text-black">{code}</span>
          </p>
        )}
      </article>
      {!bare && <ContractPrint className="w-full sm:w-auto sm:justify-self-start" />}
    </div>
  );
}

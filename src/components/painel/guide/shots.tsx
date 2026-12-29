/** As fotos para tirar, numeradas. A mesma lista na sugestão e no cadastro do trabalho */
export function Shots({ shots, className }: { shots: readonly string[]; className?: string }) {
  return (
    <div className={className}>
      <p className="text-[13px] font-medium leading-tight text-fg-2">{shots.length > 1 ? "Fotos para tirar" : "Foto para tirar"}</p>
      <ol className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-2">
        {shots.map((s, n) => (
          <li key={s} className="flex items-start gap-2.5 text-[14.5px] leading-snug text-ink">
            <span aria-hidden className="grid size-5 shrink-0 place-items-center rounded-full border-[1.5px] border-line-2 text-[11.5px] font-semibold tabular-nums text-fg-2">
              {n + 1}
            </span>
            <span className="min-w-0 [overflow-wrap:anywhere]">{s}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

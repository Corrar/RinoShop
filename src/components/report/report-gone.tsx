/** A mesma resposta para link errado, vencido ou cancelado */
export function ReportGone() {
  return (
    <div role="status" className="text-center">
      <h1 className="text-[24px] font-bold leading-tight tracking-[-0.03em] text-ink">Este link não vale mais</h1>
      <p className="mt-2 text-[15px] leading-snug text-fg-2">Peça um link novo para quem fez o seu atendimento.</p>
    </div>
  );
}

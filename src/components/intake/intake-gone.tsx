/** A mesma resposta para link errado, vencido, cancelado ou já usado */
export function IntakeGone() {
  return (
    <div role="status" className="text-center">
      <h1 className="text-[24px] font-bold leading-tight tracking-[-0.03em] text-ink">Este link não vale mais</h1>
      <p className="mt-2 text-[15px] leading-snug text-fg-2">Já enviou? Está tudo certo. Se não, peça um link novo para quem vai atender você.</p>
    </div>
  );
}

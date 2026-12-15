/** Entrar e cadastrar: o fundo vermelho aparece na hora, com um indicador discreto */
export default function AuthLoading() {
  return (
    <div className="grid min-h-dvh place-items-center bg-brand" aria-busy="true" aria-label="Carregando">
      <span className="size-8 animate-spin rounded-full border-[3px] border-white/35 border-t-white motion-reduce:animate-none" />
    </div>
  );
}

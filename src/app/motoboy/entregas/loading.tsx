/** A forma da tela inicial enquanto ela chega: o mapa no alto e o painel */
export default function Loading() {
  return (
    <div role="status" aria-label="Carregando" className="-mx-4">
      <div className="h-[clamp(220px,40dvh,380px)] animate-pulse bg-sunken motion-reduce:animate-none" />
      <div className="relative -mt-7 grid min-h-[60dvh] content-start gap-4 rounded-t-[28px] bg-bg px-4 pt-4">
        {[0, 1].map((i) => (
          <div key={i} className="h-44 animate-pulse rounded-[24px] bg-card shadow-float motion-reduce:animate-none" />
        ))}
      </div>
    </div>
  );
}

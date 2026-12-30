import type { ReactNode } from "react";

/** A sala de vidro do app: o fundo de cor fica parado atrás de tudo, e as peças .vd de dentro viram vidro (globals.css) */
export const GlassRoom = ({ children }: { children?: ReactNode }) => (
  <div data-app="entrega" className="relative isolate min-h-dvh">
    {/* data-glass-skip: o vidro líquido pinta a cor do próprio cartão, não esta */}
    <span aria-hidden data-glass-skip="" className="vd-fundo pointer-events-none fixed inset-0 -z-10" />
    {children}
  </div>
);

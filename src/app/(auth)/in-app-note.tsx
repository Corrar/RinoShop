"use client";

import { useInAppBrowser } from "@/lib/in-app-browser";
import { cn } from "@/lib/utils";

/** Por que o Google pode não abrir aqui, e como sair do navegador do Instagram ou do Facebook */
export function InAppNote({ app, className }: { app: string; className?: string }) {
  return (
    <p role="note" className={cn("text-[13px] font-medium leading-snug", className)}>
      Você abriu o Vitraa dentro do {app}, e o Google não deixa entrar por aqui. Use o e-mail ou toque nos três pontinhos no alto da tela e escolha a opção de
      abrir no navegador.
    </p>
  );
}

/** O mesmo aviso onde os botões vêm de uma tela que não sabe do navegador (cadastro de empresa) */
export function InAppNotice({ className }: { className?: string }) {
  const app = useInAppBrowser();
  return app ? <InAppNote app={app} className={className} /> : null;
}

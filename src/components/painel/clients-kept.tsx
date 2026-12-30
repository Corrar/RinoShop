/** Loja que saiu do app: até quando a dona ainda baixa as fichas. Fica no cadastro, que é onde ela cai ao entrar */
export function ClientsKept({ until }: { /** AAAA-MM-DD */ until: string }) {
  const [, month, day] = until.split("-");
  return (
    <aside aria-label="Fichas de pacientes" className="border-b border-line bg-sunken">
      <div className="mx-auto flex w-full max-w-[1040px] flex-wrap items-center gap-x-4 px-4 py-1.5 sm:px-6">
        <p className="min-w-0 flex-1 basis-[200px] text-[14px] leading-snug text-fg">
          Sua loja saiu do Vitraa. Baixe as fichas de pacientes até {day}/{month}.
        </p>
        <a href="/painel/pacientes/baixar" download className="inline-flex min-h-11 items-center text-[14px] font-semibold text-ink underline underline-offset-2">
          Baixar as fichas
        </a>
      </div>
    </aside>
  );
}

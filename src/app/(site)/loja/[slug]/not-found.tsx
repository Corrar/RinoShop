import Link from "next/link";
import { Store } from "lucide-react";

export default function StoreNotFound() {
  return (
    <div className="mx-auto grid max-w-lg justify-items-center gap-2 px-6 py-24 text-center">
      <span className="mb-2 grid size-16 place-items-center rounded-full bg-sunken text-fg-3">
        <Store className="size-7" strokeWidth={1.6} />
      </span>
      <h1 className="text-[22px] font-semibold text-ink">Loja não encontrada</h1>
      <p className="text-[14px] text-fg-2">
        Esta loja pode ter saído do ar ou mudado de endereço. Que tal buscar outra opção na cidade?
      </p>
      <div className="mt-4 flex gap-2">
        <Link
          href="/buscar"
          className="inline-flex h-11 items-center rounded-[8px] bg-coral px-5 text-[14px] font-semibold text-white transition-colors hover:bg-[#d01a27]"
        >
          Buscar lojas
        </Link>
        <Link
          href="/"
          className="inline-flex h-11 items-center rounded-[8px] px-5 text-[14px] font-semibold text-coral transition-colors hover:bg-coral-soft"
        >
          Ir para o início
        </Link>
      </div>
    </div>
  );
}

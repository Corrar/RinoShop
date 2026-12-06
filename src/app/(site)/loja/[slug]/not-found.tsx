import Link from "next/link";
import { Store } from "lucide-react";

export default function StoreNotFound() {
  return (
    <div className="mx-auto grid max-w-lg justify-items-center gap-3 px-6 py-24 text-center">
      <span className="grid size-14 place-items-center rounded-2xl bg-sunken text-fg-2">
        <Store className="size-6" />
      </span>
      <h1 className="font-display text-[30px] font-bold tracking-[-0.045em]">Loja não encontrada</h1>
      <p className="text-[14.5px] text-fg-3">
        Esta loja pode ter saído do ar ou mudado de endereço. Que tal buscar outra opção na cidade?
      </p>
      <div className="mt-3 flex gap-2">
        <Link href="/buscar" className="inline-flex h-10 items-center rounded-full bg-fg px-5 text-[14px] font-semibold text-ink shadow-key">
          Buscar lojas
        </Link>
        <Link href="/" className="inline-flex h-10 items-center rounded-full border-[.5px] border-line-2 px-5 text-[14px] font-semibold">
          Início
        </Link>
      </div>
    </div>
  );
}

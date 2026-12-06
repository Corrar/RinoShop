import type { Metadata } from "next";
import Link from "next/link";
import { Heart } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getFavoriteStores } from "@/lib/queries/public";
import { StoreCard } from "@/components/site/store-card";
import { EmptyState } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Meus favoritos" };

export default async function FavoritesPage() {
  const user = await requireUser(undefined, "/favoritos");
  const stores = await getFavoriteStores(user.id);
  const open = stores.filter((s) => s.open).length;

  return (
    <div className="mx-auto max-w-[1240px] px-4 pt-8 sm:px-6 sm:pt-12 lg:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4 animate-fade-up">
        <div>
          <div className="eyebrow mb-2 !text-fg-3">Olá, {user.name.split(" ")[0]}</div>
          <h1 className="font-display text-[36px] font-bold leading-none tracking-[-0.05em] sm:text-[52px]">
            Seus <span className="text-pink">favoritos</span>
          </h1>
          <p className="mt-3 text-[14px] text-fg-3">
            {stores.length
              ? `${stores.length} ${stores.length === 1 ? "loja salva" : "lojas salvas"} · ${open} ${open === 1 ? "aberta" : "abertas"} agora`
              : "Toque no coração de uma loja para guardar aqui."}
          </p>
        </div>
      </header>

      {stores.length === 0 ? (
        <EmptyState
          className="mt-8"
          icon={<Heart />}
          title="Nenhum favorito ainda"
          description="Salve as lojas que você mais usa para encontrá-las rapidinho."
          action={
            <Link
              href="/"
              className="inline-flex h-10 items-center rounded-full bg-fg px-5 text-[14px] font-semibold text-ink shadow-key"
            >
              Explorar lojas
            </Link>
          }
        />
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {stores.map((s) => (
            <StoreCard key={s.id} store={s} from="FAVORITES" />
          ))}
        </div>
      )}
    </div>
  );
}

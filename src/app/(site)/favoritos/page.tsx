import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getFavoriteStores } from "@/lib/queries/public";
import { StoreCard } from "@/components/site/store-card";
import { StoreList } from "@/components/site/discovery/store-list";
import { IllustratedEmpty, pillButton } from "@/components/site/discovery/empty";

export const metadata: Metadata = { title: "Meus favoritos" };

export default async function FavoritesPage() {
  const user = await requireUser(undefined, "/favoritos");
  const stores = await getFavoriteStores(user.id);
  const open = stores.filter((s) => s.open);

  return (
    <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8">
      <header className="pt-5 animate-fade-up sm:pt-8">
        <p className="text-[13px] text-fg-3">Olá, {user.name.split(" ")[0]} 💖</p>
        <h1 className="mt-0.5 font-display text-[30px] font-bold leading-[1] tracking-[-0.045em] sm:text-[44px]">
          Seus <span className="text-pink">favoritos</span>
        </h1>
        <p className="mt-1.5 text-[13.5px] text-fg-3">
          {stores.length
            ? `${stores.length} ${stores.length === 1 ? "loja salva" : "lojas salvas"} · ${open.length} ${open.length === 1 ? "aberta" : "abertas"} agora`
            : "Toque no coração de uma loja para guardar aqui."}
        </p>
      </header>

      {stores.length === 0 ? (
        <IllustratedEmpty
          className="mt-4"
          emoji="💖"
          side={["🍔", "💊"]}
          color="#DE48AD"
          title="Nenhum favorito ainda"
          description="Salve as lojas que você mais usa para encontrá-las rapidinho — e pedir de novo em um toque."
          action={
            <Link href="/" className={pillButton("light")}>
              Explorar lojas
            </Link>
          }
        />
      ) : (
        <>
          {open.length > 0 && (
            <section className="mt-6">
              <h2 className="mb-3 font-display text-[19px] font-bold tracking-[-0.035em]">
                <span className="mr-2 inline-block size-2 rounded-full bg-mint align-middle" />
                Abertas agora
              </h2>
              <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:mx-0 lg:grid lg:grid-cols-4 lg:overflow-visible lg:px-0">
                {open.slice(0, 8).map((s) => (
                  <StoreCard key={s.id} store={s} from="FAVORITES" className="w-[260px] shrink-0 snap-start lg:w-auto" />
                ))}
              </div>
            </section>
          )}
          <section className="mt-8">
            <h2 className="mb-2 font-display text-[19px] font-bold tracking-[-0.035em]">Todas as salvas</h2>
            <StoreList stores={stores} from="FAVORITES" />
          </section>
        </>
      )}
    </div>
  );
}

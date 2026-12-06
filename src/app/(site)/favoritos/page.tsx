import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getFavoriteStores } from "@/lib/queries/public";
import { StoreList } from "@/components/site/discovery/store-list";
import { IllustratedEmpty, pillButton } from "@/components/site/discovery/empty";

export const metadata: Metadata = { title: "Meus favoritos" };

export default async function FavoritesPage() {
  const user = await requireUser(undefined, "/favoritos");
  const stores = await getFavoriteStores(user.id);
  const open = stores.filter((s) => s.open);
  const ids = stores.map((s) => s.id);

  return (
    <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
      <header className="pt-4 md:pt-8">
        <h1 className="text-[22px] font-semibold text-ink md:text-[28px]">Favoritos</h1>
        <p className="mt-0.5 text-[14px] text-fg-2">
          {stores.length
            ? `${stores.length} ${stores.length === 1 ? "loja salva" : "lojas salvas"} · ${open.length} ${open.length === 1 ? "aberta" : "abertas"} agora`
            : "Toque no coração de uma loja para guardar aqui."}
        </p>
      </header>

      {stores.length === 0 ? (
        <IllustratedEmpty
          className="mt-4"
          emoji="❤️"
          side={["🍔", "💊"]}
          title="Nenhum favorito ainda"
          description="Salve as lojas que você mais usa para encontrá-las rapidinho — e pedir de novo em um toque."
          action={
            <Link href="/" className={pillButton("coral")}>
              Explorar lojas
            </Link>
          }
        />
      ) : (
        <StoreList stores={stores} from="FAVORITES" favoriteIds={ids} className="mt-3" />
      )}
    </div>
  );
}

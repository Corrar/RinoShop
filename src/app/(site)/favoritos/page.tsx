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
        <StoreList stores={stores} from="FAVORITES" className="mt-5" />
      )}
    </div>
  );
}

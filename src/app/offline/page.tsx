import { connection } from "next/server";
import type { Metadata } from "next";
import { LogoMark } from "@/components/brand/logo";
import { Emoji } from "@/components/brand/emoji";
import { RetryButton } from "./retry";
import { SavedPages } from "./saved-list";

export const metadata: Metadata = {
  title: "Sem conexão",
  robots: { index: false, follow: false },
};

/** Tela mostrada pelo service worker quando a internet cai (fica guardada no aparelho) */
export default async function OfflinePage() {
  // dinâmica: o HTML precisa do nonce da CSP desta resposta
  await connection();
  return (
    <main className="grid min-h-dvh place-items-center bg-card px-6 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
      <div className="fade-in grid max-w-sm justify-items-center text-center">
        <div className="relative mb-5 grid size-[128px] place-items-center">
          <span aria-hidden className="absolute inset-0 rounded-full bg-sunken" />
          <Emoji char="🛵" className="relative text-[64px] drop-shadow-[0_8px_10px_rgb(0_0_0/.12)]" />
          <span className="absolute -right-1 top-1 grid size-10 place-items-center rounded-full bg-card shadow-pop">
            <LogoMark className="size-6" />
          </span>
        </div>
        <h1 className="text-[22px] font-semibold text-ink">Você está sem internet</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-fg-2">
          Confira o Wi-Fi ou os dados móveis. Assim que a conexão voltar, a página recarrega sozinha.
        </p>
        <RetryButton />
        <SavedPages />
      </div>
    </main>
  );
}

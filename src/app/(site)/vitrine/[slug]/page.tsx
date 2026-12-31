import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { currentCity } from "@/lib/city";
import { zonedClock } from "@/lib/hours";
import { SHELF_KEYS, SHELVES, buildHomeShelves, homeTitle, shelfText, vitrineOf } from "@/lib/home-shelves";
import { getPhotoTiles } from "@/lib/queries/public";
import { storeZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";
import { CHIP_RAIL, chip } from "@/components/site/bits";
import { IllustratedEmpty, pillButton } from "@/components/site/discovery/empty";
import { HomeHeading } from "@/components/site/home/heading";
import { PhotoTile } from "@/components/site/home/photo-product";

// muda com a cidade escolhida (cookie) e repete o que já está nas lojas: fora do Google
export async function generateMetadata(props: PageProps<"/vitrine/[slug]">): Promise<Metadata> {
  const found = vitrineOf([], (await props.params).slug);
  return { title: found ? shelfText(found.title) : "Vitrine", robots: { index: false } };
}

/** "Ver mais" do Início: todos os produtos com foto de uma prateleira (fome, doce…) ou de um tipo (pastéis…) */
export default async function VitrinePage(props: PageProps<"/vitrine/[slug]">) {
  const { slug } = await props.params;
  const city = await currentCity();
  const all = await getPhotoTiles(city);
  const v = vitrineOf(all, slug);
  if (!v) notFound();
  // as outras vitrines que têm o que mostrar nesta cidade
  const chips = [
    ...SHELF_KEYS.filter((k) => k === slug || vitrineOf(all, k)!.items.length >= 3).map((k) => ({ slug: k as string, label: SHELVES[k].word })),
    ...buildHomeShelves(all).types.map((t) => ({ slug: t.slug, label: t.label })),
  ];
  // o mesmo título em que a pessoa tocou no Início
  const key = SHELF_KEYS.find((k) => k === slug);
  const title = key ? homeTitle(key, zonedClock(undefined, storeZone(city.uf)).minutes) : shelfText(v.title);
  return (
    <div className="mx-auto max-w-[1200px] px-4 pt-2 sm:px-6 md:pt-10">
      {chips.length > 1 && (
        <nav aria-label="Vitrines" className={cn("no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-wrap lg:px-0", CHIP_RAIL)}>
          {chips.map((c) => (
            <Link key={c.slug} href={`/vitrine/${c.slug}`} replace aria-current={c.slug === slug ? "page" : undefined} className={cn(chip(c.slug === slug), "px-3.5 first-letter:uppercase")}>
              <span className="first-letter:uppercase">{c.label}</span>
            </Link>
          ))}
        </nav>
      )}
      <div className="mt-5 sm:mt-7">
        <HomeHeading as="h1" title={title} />
        {v.items.length > 0 ? (
          <div className="stagger grid grid-cols-2 gap-x-3.5 gap-y-5 sm:grid-cols-3 sm:gap-x-4 sm:gap-y-7 lg:grid-cols-4 xl:grid-cols-5">
            {v.items.map((p, i) => (
              <PhotoTile key={p.id} item={p} art="h-[clamp(130px,41vw,190px)] sm:h-[200px]" priority={i < 2} />
            ))}
          </div>
        ) : (
          <IllustratedEmpty
            emoji="🏪"
            side={["🌙", "🔎"]}
            title={`Ainda não tem em ${city.name}`}
            description="As lojas da cidade ainda não colocaram fotos desse tipo de produto."
            action={
              <Link href="/" className={pillButton("light")}>
                Voltar ao início
              </Link>
            }
          />
        )}
      </div>
    </div>
  );
}

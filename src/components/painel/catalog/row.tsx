import Link from "next/link";
import { toggleProductAvailable } from "@/app/painel/produtos/actions";
import { courseSummary } from "@/components/painel/courses/class-form";
import { ItemArt } from "@/components/site/item-art";
import { courseMonthly } from "@/components/site/store/course-text";
import { priceOptions } from "@/lib/addons";
import { pricedOptions } from "@/lib/build";
import { priceEdit, rowNote, stockEdit, switchWords, type ListItem, type ListSale, type RowNote } from "@/lib/catalog-list";
import { parseCourse } from "@/lib/course";
import { priceText, promoOf, referenceText, shownPrice } from "@/lib/price-type";
import { cn } from "@/lib/utils";
import type { StoreKind } from "@/lib/verticals";
import { AvailabilityToggle } from "../availability-toggle";
import { PriceTap, StockTap } from "./value-tap";

const TONE: Record<RowNote["tone"], string> = { bad: "font-semibold text-coral", warn: "font-semibold text-amber-deep", plain: "text-fg-2" };

/** Um item: nome (abre o cadastro), preço e quantidade (mudam ali mesmo), uma informação só e a chave */
export function CatalogRow({ product: p, sale, kind, emoji, art, classes }: { product: ListItem & { id: string; name: string }; sale: ListSale; kind: StoreKind; emoji: string; /** miniatura: some onde ninguém põe foto */ art: boolean; /** turmas, quando é curso */ classes: number }) {
  const course = parseCourse(p.course);
  // o mesmo preço que o cliente lê, em todos os jeitos de cobrar (p já traz a medida)
  const price = shownPrice({ ...p, options: pricedOptions(p, priceOptions(p.options)) });
  const text = course ? courseMonthly(p.price) : priceText(price);
  const promo = promoOf(price);
  const edit = priceEdit(p);
  const stock = stockEdit(p, kind);
  const note = rowNote(p, sale, kind, classes);
  // acabou o estoque: o botão "Repor" já diz
  const said = note && !(stock && p.stock === 0 && note.tone === "plain") ? note : null;
  const reference = referenceText(p);
  return (
    // o nome é o link da linha toda; preço, quantidade e chave ficam por cima dele
    <li className="relative flex items-center gap-3 py-3">
      {art && <ItemArt name="" imageUrl={p.imageUrl} emoji={emoji} dim={!p.available} sizes="56px" rounded="rounded-[14px]" className="size-14 shrink-0" />}
      <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-1.5">
        <Link href={`/painel/produtos/${p.id}`} className={cn("line-clamp-2 text-[15.5px] font-semibold leading-snug tracking-[-0.01em] [overflow-wrap:anywhere] after:absolute after:inset-0", p.available ? "text-ink" : "text-fg-2")}>
          {p.name}
        </Link>
        <div className="flex min-h-8 flex-wrap items-center gap-x-2 gap-y-1.5 text-[13px] leading-snug">
          {edit ? (
            <PriceTap id={p.id} name={p.name} cents={p.price} text={text} from={edit === "FROM"} className="-ml-0.5" />
          ) : (
            <span className="flex flex-wrap items-baseline gap-x-1.5">
              {/* o texto da medida e da quantidade vem junto ("o kg", "o cento"), também na promoção */}
              <b className="text-[14px] font-semibold text-ink">{text}</b>
              {promo && <s className="text-fg-3">{promo.was}</s>}
              {reference && <span className="text-fg-2">{reference}</span>}
            </span>
          )}
          {stock && <StockTap id={p.id} name={p.name} stock={p.stock!} />}
          {said ? <span className={TONE[said.tone]}>{said.text}</span> : course && p.available && <span className={TONE.plain}>{courseSummary(course, classes)}</span>}
        </div>
      </div>
      <AvailabilityToggle compact available={p.available} action={toggleProductAvailable.bind(null, p.id)} name={p.name} {...switchWords(kind, course !== null)} className="hit relative z-10" />
    </li>
  );
}

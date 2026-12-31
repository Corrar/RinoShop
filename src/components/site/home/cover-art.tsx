import { CategoryFigure } from "@/components/brand/category-figure";
import { Emoji } from "@/components/brand/emoji";
import { StoreLogo } from "@/components/brand/store-visuals";
import { UploadedImage } from "@/components/ui/uploaded-image";
import { cn } from "@/lib/utils";
import { promoBg, type PromoBannerData } from "../promo-banner";

/** quanto mais longo o nome, menor a letra: cabe em até três linhas ao lado do botão */
const titleSize = (t: string) => {
  const word = Math.max(...t.split(/\s+/).map((w) => w.length));
  return t.length > 38 || word > 13 ? "text-[22px]" : t.length > 22 || word > 10 ? "text-[26px]" : "text-[32px]";
};

/**
 * Um quadro do topo do Início: a foto inteira, o nome grande embaixo e o botão branco com o preço.
 * O anúncio usa o mesmo desenho, com "Patrocinado", a cor e o texto do lojista. No computador vira um cartão.
 */
export function CoverArt({
  banner: b,
  priority,
  phone,
}: {
  banner: PromoBannerData;
  priority?: boolean;
  /** prévia do painel: fica com as medidas do celular mesmo aberta no computador */
  phone?: boolean;
}) {
  const p = b.photo;
  const store = p?.store ?? b.store;
  const wide = (c: string) => (phone ? "" : c);
  const title = p?.name ?? b.title;
  const chip = !p ? "Patrocinado" : p.when === p.store.name ? null : p.when;
  const bg = p ? undefined : promoBg(b.bg);
  const sizes = "(min-width: 1024px) 580px, (min-width: 768px) 64vw, 100vw";
  return (
    <span className={cn("absolute inset-0 block overflow-hidden text-white", p && "bg-[#26211d]")} style={{ background: bg }}>
      {p ? (
        <UploadedImage
          src={p.imageUrl}
          alt=""
          sizes={sizes}
          priority={priority}
          className="object-cover"
          fallback={
            <span aria-hidden className="absolute inset-x-0 bottom-[150px] top-12 grid place-items-center text-[130px] leading-none">
              <Emoji char={p.emoji} />
            </span>
          }
        />
      ) : b.imageUrl ? (
        // a foto do anúncio aparece inteira, na proporção em que o lojista a recortou (4:3), e se funde com a cor dele
        <span
          className={cn(
            "absolute inset-x-0 top-0 block aspect-[4/3] [mask-image:linear-gradient(#000_72%,transparent)]",
            wide("md:inset-y-0 md:left-auto md:aspect-auto md:w-[56%] md:[mask-image:linear-gradient(270deg,#000_60%,transparent)]"),
          )}
        >
          <UploadedImage src={b.imageUrl} alt="" sizes={sizes} priority={priority} className="object-cover" />
        </span>
      ) : (
        <span aria-hidden className={cn("absolute inset-x-0 bottom-[150px] top-12 grid place-items-center text-[min(52vw,220px)] leading-none", wide("md:inset-y-0 md:left-auto md:w-[50%] md:text-[190px]"))}>
          {b.category ? <CategoryFigure category={b.category} eager={priority} /> : <Emoji char={b.emoji} />}
        </span>
      )}
      <span
        aria-hidden
        className={cn("absolute inset-0", p ? "bg-[linear-gradient(180deg,rgb(0_0_0/.38)_0,transparent_24%,transparent_38%,rgb(0_0_0/.82)_90%)]" : cn("bg-[linear-gradient(180deg,rgb(0_0_0/.26)_0,transparent_24%,transparent_55%,rgb(0_0_0/.3))]", wide("md:hidden")))}
      />

      <span className={cn("absolute inset-x-5 bottom-[62px] flex items-end gap-3", wide("md:inset-x-6 md:bottom-6"))}>
        <span className="grid min-w-0 flex-1 justify-items-start">
          {chip && (
            <span className={cn("mb-2.5 inline-flex h-[25px] max-w-full items-center rounded-full px-[11px] text-[12px] font-semibold", p?.when === "Aberta agora" ? "bg-[#23804a]" : "bg-black/45 backdrop-blur-md")}>
              <span className="truncate">{chip}</span>
            </span>
          )}
          <b className={cn("line-clamp-3 max-w-full pb-[0.12em] text-balance break-words font-bold leading-[1.05] tracking-[-0.045em]", titleSize(title))}>{title}</b>
          {!p && b.subtitle && b.subtitle !== store?.name && <span className="mt-1.5 line-clamp-2 text-[13.5px] font-medium leading-snug text-white/90">{b.subtitle}</span>}
          {store && (
            <span className="mt-2 flex max-w-full items-center gap-2 text-[13.5px] font-medium">
              <StoreLogo name={store.name} logoUrl={store.logoUrl} color={store.brandColor} size={26} />
              <span className="truncate">{store.name}</span>
            </span>
          )}
        </span>
        <span className="grid min-h-[56px] max-w-[46%] shrink-0 content-center justify-items-center rounded-[20px] bg-white px-4 py-2 text-center text-[#121211]">
          {p ? (
            <>
              <span className="text-[12px] font-medium leading-tight">{p.from ? "A partir de" : p.now ? "Pedir" : "Ver"}</span>
              <b className="text-[15.5px] font-bold leading-tight tracking-[-0.03em] whitespace-nowrap">{p.value}</b>
              {p.unit && <span className="text-[11.5px] font-medium leading-tight">{p.unit}</span>}
            </>
          ) : (
            <>
              <b className="line-clamp-2 text-[14px] font-bold leading-tight tracking-[-0.02em]">{b.cta}</b>
              {b.couponCode && (
                <span className="mt-0.5 text-[11.5px] font-medium leading-tight">
                  cupom <span className="break-all font-bold">{b.couponCode}</span>
                </span>
              )}
            </>
          )}
        </span>
      </span>
    </span>
  );
}

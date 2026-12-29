/* eslint-disable @next/next/no-img-element */
import { db } from "@/lib/db";
import { visibleStoreWhere } from "@/lib/billing";
import { money } from "@/lib/format";
import { brandLogoPng, BrandBar, clip, emojiPng, INK, ogResponse, remotePng } from "@/lib/og";
import { listPrice, priceUnit } from "@/lib/list-price";
import { priceText, promoOf } from "@/lib/price-type";
import { initials, readableOn } from "@/lib/utils";
import { COURSE_EMOJI, productEmoji } from "@/lib/visuals";

/* Prévia de um produto (link /loja/<slug>?produto=<id>): foto, nome, preço e loja */
export const revalidate = 3600;

export async function GET(_req: Request, ctx: RouteContext<"/og/produto/[id]">) {
  const { id } = await ctx.params;
  const visible = await visibleStoreWhere();
  const p = await db.product.findFirst({
    where: { id, available: true, store: visible },
    select: {
      name: true,
      description: true,
      price: true,
      promoPrice: true,
      priceType: true,
      options: true,
      measure: true,
      build: true,
      comboItems: true,
      course: true,
      requiresPrescription: true,
      imageUrl: true,
      section: true,
      tags: true,
      store: { select: { name: true, logoUrl: true, brandColor: true, serviceKind: true, category: { select: { slug: true, icon: true } } } },
    },
  });
  const brand = await brandLogoPng("vermelho");
  if (!p) {
    return ogResponse(
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#FFFFFF", fontFamily: "Inter" }}>
        <BrandBar logo={brand} cta="o comércio da Região num só app" />
      </div>,
    );
  }

  const color = p.store.brandColor || "#EE5641";
  const [photo, art, logo] = await Promise.all([
    remotePng(p.imageUrl, 560, 630),
    p.imageUrl ? Promise.resolve(null) : emojiPng(p.course != null ? COURSE_EMOJI : productEmoji(p, p.store.category, p.store.serviceKind), 280),
    remotePng(p.store.logoUrl, 64, 64),
  ]);
  const shown = listPrice({ ...p, promoPrice: p.requiresPrescription ? null : p.promoPrice });
  const promo = promoOf(shown);
  const name = clip(p.name, 48);
  // "a partir de" e "o kg" vão menores, ao lado do número
  const value = priceText({ price: shown.price, promoPrice: shown.promoPrice, priceType: shown.priceType === "FROM" ? "FIXED" : shown.priceType });
  const now = promo ? shown.promoPrice! : shown.price;
  const range = shown.priceType !== "FROM" && shown.max != null && shown.max > now;
  const per = now > 0 ? priceUnit(shown) : null;

  return ogResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", background: "#FFFFFF", fontFamily: "Inter" }}>
      {/* foto ou ilustração do produto */}
      <div style={{ display: "flex", position: "relative", width: 560, height: "100%", background: "#F2F2F2", alignItems: "center", justifyContent: "center" }}>
        {photo ? (
          <img src={photo} width={560} height={630} alt="" style={{ position: "absolute", inset: 0 }} />
        ) : art ? (
          <img src={art} width={280} height={280} alt="" />
        ) : null}
        {promo && (
          <div style={{ position: "absolute", left: 32, top: 32, display: "flex", height: 52, padding: "0 20px", alignItems: "center", borderRadius: 10, background: "#13804B", color: "#FFFFFF", fontSize: 26, fontWeight: 800 }}>
            {promo.pct === null ? "Promoção" : `${promo.pct}% OFF`}
          </div>
        )}
      </div>

      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 640, padding: "56px 56px 52px 56px" }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            {logo ? (
              <img src={logo} width={52} height={52} style={{ borderRadius: 26, border: "2px solid #EDEDED" }} alt="" />
            ) : (
              <div style={{ width: 52, height: 52, borderRadius: 26, background: color, color: readableOn(color), display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, fontWeight: 800 }}>
                {initials(p.store.name)}
              </div>
            )}
            <span style={{ fontSize: 28, fontWeight: 600, color: "#3F3F3F" }}>{clip(p.store.name, 30)}</span>
          </div>
          <span style={{ marginTop: 30, fontSize: name.length > 26 ? 52 : 62, fontWeight: 800, color: INK, lineHeight: 1.06, letterSpacing: -1.8 }}>{name}</span>
          {p.description && <span style={{ marginTop: 16, fontSize: 26, color: "#6B6B6B", lineHeight: 1.35 }}>{clip(p.description, 90)}</span>}
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: 18, marginTop: 30 }}>
            {shown.priceType === "FROM" && <span style={{ fontSize: 30, color: "#6B6B6B" }}>a partir de</span>}
            <span style={{ fontSize: range ? 44 : 54, fontWeight: 800, color: promo ? "#13804B" : INK, letterSpacing: -1 }}>
              {range ? `${value} a ${money(shown.max!)}` : value}
            </span>
            {per && <span style={{ fontSize: 30, color: "#6B6B6B" }}>{clip(per, 34)}</span>}
            {promo && <span style={{ fontSize: 32, color: "#9A9A9A", textDecoration: "line-through" }}>{promo.was}</span>}
            {shown.about ? <span style={{ fontSize: 30, color: "#6B6B6B" }}>a partir de {money(shown.about)}</span> : null}
          </div>
        </div>
        <BrandBar cta={p.course != null ? "Matrícula pelo app" : undefined} logo={brand} />
      </div>
    </div>,
  );
}

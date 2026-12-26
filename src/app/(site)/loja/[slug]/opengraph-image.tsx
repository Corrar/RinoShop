/* eslint-disable @next/next/no-img-element */
import { couponHeadline } from "@/lib/cart";
import { deliveryShareText, storeFeeRange } from "@/lib/delivery-text";
import { brandLogoPng, Art, BrandBar, clip, emojiPng, INK, OG_SIZE, ogResponse, remotePng } from "@/lib/og";
import { getStorePage } from "@/lib/queries/public";
import { initials, readableOn } from "@/lib/utils";
import { storeKindOf } from "@/lib/verticals";
import { categoryEmoji } from "@/lib/visuals";

/* Prévia da loja ao compartilhar o link: logo, nome, nota, entrega e cupom */
export const alt = "Loja no Vitraa";
export const size = OG_SIZE;
export const contentType = "image/png";
export const revalidate = 3600;

function Chip({ children, tone = "gray" }: { children: React.ReactNode; tone?: "gray" | "red" | "green" | "amber" }) {
  const tones = {
    gray: { background: "#F2F2F2", color: INK },
    red: { background: "#FDECEE", color: "#C8102E" },
    green: { background: "#E6F6EC", color: "#13804B" },
    amber: { background: "#FFF4D6", color: "#8A5A00" },
  };
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        height: 54,
        padding: "0 22px",
        borderRadius: 27,
        fontSize: 26,
        fontWeight: 600,
        ...tones[tone],
      }}
    >
      {children}
    </div>
  );
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const store = await getStorePage(slug);
  const brand = await brandLogoPng("vermelho");

  if (!store) {
    return ogResponse(
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#FFFFFF", fontFamily: "Inter" }}>
        <BrandBar logo={brand} cta="o comércio da Região num só app" />
      </div>,
    );
  }

  const color = store.brandColor || "#EE5641";
  const emoji = categoryEmoji(store.category);
  const [logo, cover, art, ticketArt] = await Promise.all([
    remotePng(store.logoUrl, 160, 160),
    remotePng(store.coverUrl, 470, 630),
    emojiPng(emoji, 260),
    emojiPng("🎟️", 64),
  ]);
  const coupon = store.coupons[0];
  const rating = store.ratingCount > 0 ? store.ratingAvg.toFixed(1).replace(".", ",") : null;
  const kind = storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices });
  const delivery = store.deliveryAvailable
    ? { text: deliveryShareText({ ...store, kind }), tone: kind !== "service" && storeFeeRange(store).max === 0 ? ("green" as const) : ("gray" as const) }
    : // garagem sem produto à venda não tem retirada
      store.pickupAvailable && !(store.sellsVehicles && store.products.length === 0)
      ? { text: kind === "service" ? "Atende no local" : "Retirada na loja", tone: "gray" as const }
      : null;
  const name = clip(store.name, 34);
  const tagline = clip(store.tagline || store.description || `${store.category.name} em ${store.city}`, 70);

  return ogResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", background: "#FFFFFF", fontFamily: "Inter" }}>
      {/* lado das informações */}
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 730, padding: "56px 56px 52px 64px" }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          {logo ? (
            <img src={logo} width={120} height={120} style={{ borderRadius: 60, border: "2px solid #EDEDED" }} alt="" />
          ) : (
            <div
              style={{
                width: 120,
                height: 120,
                borderRadius: 60,
                background: color,
                color: readableOn(color),
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 46,
                fontWeight: 800,
                letterSpacing: -1,
              }}
            >
              {initials(store.name)}
            </div>
          )}
          <span style={{ marginTop: 28, fontSize: name.length > 22 ? 54 : 66, fontWeight: 800, color: INK, lineHeight: 1.04, letterSpacing: -2 }}>
            {name}
          </span>
          <span style={{ marginTop: 14, fontSize: 28, color: "#6B6B6B", lineHeight: 1.3 }}>
            {store.category.name} · {tagline}
          </span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 30 }}>
            {rating && (
              <Chip tone="amber">
                <svg width="28" height="28" viewBox="0 0 24 24">
                  <path fill="#F5A100" d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z" />
                </svg>
                {rating}
                <span style={{ fontWeight: 400, color: "#8A6A2A" }}>({store.ratingCount})</span>
              </Chip>
            )}
            {delivery && <Chip tone={delivery.tone}>{delivery.text}</Chip>}
            {coupon && (
              <Chip tone="red">
                {ticketArt ? <img src={ticketArt} width={34} height={34} alt="" /> : null}
                {coupon.discountType === "FREE_DELIVERY"
                  ? `Cupom de ${couponHeadline(coupon, kind).toLowerCase()}`
                  : coupon.discountType === "GIFT"
                    ? "Cupom com brinde"
                    : `Cupom de ${couponHeadline(coupon)}`}
              </Chip>
            )}
          </div>
        </div>
        <BrandBar logo={brand} />
      </div>

      {/* lado da arte: foto de capa ou cor da marca com a ilustração da categoria */}
      <div
        style={{
          display: "flex",
          position: "relative",
          width: 470,
          height: "100%",
          overflow: "hidden",
          background: color,
        }}
      >
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(255,255,255,.18) 0%, rgba(255,255,255,0) 45%, rgba(0,0,0,.14) 100%)" }} />
        {cover ? (
          <img src={cover} width={470} height={630} alt="" style={{ position: "absolute", inset: 0 }} />
        ) : (
          <>
            <div
              style={{
                position: "absolute",
                left: 55,
                top: 135,
                width: 360,
                height: 360,
                borderRadius: 180,
                background: "rgba(255,255,255,.92)",
                boxShadow: "inset 0 -16px 40px rgba(0,0,0,.10)",
              }}
            />
            <Art src={art} size={250} style={{ left: 110, top: 190, transform: "rotate(-10deg)" }} />
          </>
        )}
      </div>
    </div>,
  );
}

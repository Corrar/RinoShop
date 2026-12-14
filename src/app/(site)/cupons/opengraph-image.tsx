import { getActiveCoupons } from "@/lib/queries/public";
import { brandLogoPng, Art, BrandBar, emojiPng, OG_SIZE, ogResponse, RED } from "@/lib/og";

/* Prévia de /cupons: maior desconto e quantos cupons estão valendo */
export const alt = "Cupons de desconto das lojas de Rinópolis no Vitraa";
export const size = OG_SIZE;
export const contentType = "image/png";
export const revalidate = 3600;

export default async function Image() {
  const [coupons, logo, ticket, money, gift] = await Promise.all([
    getActiveCoupons(500).catch(() => []),
    brandLogoPng("branco"),
    emojiPng("🎟️", 280),
    emojiPng("💸", 180),
    emojiPng("🎁", 170),
  ]);
  const best = coupons.reduce((m, c) => (c.discountType === "PERCENT" ? Math.max(m, c.discountValue) : m), 0);
  const stores = new Set(coupons.map((c) => c.store.id)).size;
  const count = coupons.length;

  return ogResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        position: "relative",
        background: `linear-gradient(135deg, ${RED} 0%, #B3121F 100%)`,
        fontFamily: "Inter",
        overflow: "hidden",
      }}
    >
      <div style={{ position: "absolute", right: -90, top: 45, width: 540, height: 540, borderRadius: 270, background: "#FFFFFF", boxShadow: "inset 0 -20px 50px rgba(0,0,0,.10)" }} />
      <Art src={ticket} size={270} style={{ right: 85, top: 165, transform: "rotate(-12deg)" }} />
      <Art src={money} size={150} style={{ right: 330, top: 80, transform: "rotate(-16deg)" }} />
      <Art src={gift} size={140} style={{ right: 40, top: 400, transform: "rotate(12deg)" }} />

      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "64px 72px", width: 740 }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <span style={{ fontSize: 26, fontWeight: 600, color: "rgba(255,255,255,.85)", letterSpacing: 2, textTransform: "uppercase" }}>
            Cupons de Rinópolis
          </span>
          <span style={{ marginTop: 18, fontSize: best > 0 ? 92 : 76, fontWeight: 800, color: "#FFFFFF", lineHeight: 1, letterSpacing: -3 }}>
            {best > 0 ? `Até ${best}% OFF` : "Descontos na cidade"}
          </span>
          <span style={{ marginTop: 14, fontSize: 40, fontWeight: 600, color: "#FFFFFF", letterSpacing: -1 }}>nas lojas da cidade</span>
          {count > 0 && (
            <span style={{ marginTop: 26, fontSize: 30, color: "rgba(255,255,255,.92)" }}>
              {count} {count === 1 ? "cupom ativo" : "cupons ativos"} em {stores} {stores === 1 ? "loja" : "lojas"}
            </span>
          )}
        </div>
        <BrandBar logo={logo} cta="copie o código e economize" dark />
      </div>
    </div>,
  );
}

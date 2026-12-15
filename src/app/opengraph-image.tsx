import { brandLogoPng, Art, BrandBar, emojiPng, OG_SIZE, ogResponse, RED } from "@/lib/og";

/* Prévia padrão do site (início e páginas sem imagem própria) */
export const alt = "Vitraa: lojas, restaurantes, serviços e cupons do comércio da Região num só app";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image() {
  const [logo, burger, pizza, cart, gift, ticket, pill] = await Promise.all([
    brandLogoPng("branco"),
    emojiPng("🍔", 240),
    emojiPng("🍕", 220),
    emojiPng("🛒", 220),
    emojiPng("🎁", 180),
    emojiPng("🎟️", 200),
    emojiPng("💊", 160),
  ]);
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
      {/* prato branco com as ilustrações */}
      <div
        style={{
          position: "absolute",
          right: -120,
          top: 15,
          width: 600,
          height: 600,
          borderRadius: 300,
          background: "#FFFFFF",
          boxShadow: "inset 0 -20px 50px rgba(0,0,0,.10)",
        }}
      />
      <Art src={burger} size={240} style={{ right: 160, top: 180, transform: "rotate(-8deg)" }} />
      <Art src={pizza} size={170} style={{ right: 380, top: 90, transform: "rotate(-18deg)" }} />
      <Art src={cart} size={170} style={{ right: 40, top: 60, transform: "rotate(10deg)" }} />
      <Art src={ticket} size={160} style={{ right: 380, top: 380, transform: "rotate(-12deg)" }} />
      <Art src={gift} size={130} style={{ right: 60, top: 420, transform: "rotate(14deg)" }} />
      <Art src={pill} size={110} style={{ right: 250, top: 470, transform: "rotate(30deg)" }} />

      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "64px 72px", width: 720 }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <span style={{ fontSize: 26, fontWeight: 600, color: "rgba(255,255,255,.85)", letterSpacing: 2, textTransform: "uppercase" }}>
            Comércio da Região
          </span>
          <span style={{ marginTop: 18, fontSize: 76, fontWeight: 800, color: "#FFFFFF", lineHeight: 1.02, letterSpacing: -2.5 }}>
            O comércio da Região num só app
          </span>
          <span style={{ marginTop: 24, fontSize: 30, color: "rgba(255,255,255,.92)", lineHeight: 1.35 }}>
            Lojas, restaurantes, serviços e cupons. Peça direto pelo WhatsApp.
          </span>
        </div>
        <BrandBar logo={logo} cta="grátis, sem cadastro" dark />
      </div>
    </div>,
  );
}

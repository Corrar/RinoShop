/* eslint-disable @next/next/no-img-element */
import "server-only";
import QRCode from "qrcode";
import { brandLogoPng, clip, INK, pngResponse, RED, remotePng } from "./og";
import { KIT_PIECES, kitCopy, kitDisplayUrl, kitFilename, kitUrl, type KitPiece } from "./promo-kit";
import { initials, readableOn } from "./utils";
import type { StoreKind } from "./verticals";

/**
 * As peças do kit de divulgação, geradas na hora com o nome, a cor e o logo da loja:
 * cartaz A4 para imprimir e imagem para status/stories. O QR code leva à loja com a
 * origem "qr", para o painel contar as visitas.
 */
export type KitStore = { name: string; slug: string; brandColor: string; logoUrl: string | null; kind: StoreKind };

const validColor = (c: string) => (/^#[0-9a-f]{6}$/i.test(c) ? c : RED);

/** QR code em PNG: preto no branco, com margem (zona de silêncio) e correção média — lê fácil impresso */
const qrPng = (url: string, px: number) =>
  QRCode.toDataURL(url, { width: px, margin: 2, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#FFFFFF" } });

function Logo({ src, name, size, color, onColor }: { src: string | null; name: string; size: number; color: string; onColor: string }) {
  return src ? (
    <img src={src} width={size} height={size} alt="" style={{ borderRadius: size / 2, border: "6px solid #FFFFFF" }} />
  ) : (
    <div
      style={{
        display: "flex",
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: "center",
        justifyContent: "center",
        background: onColor,
        color,
        fontSize: size * 0.4,
        fontWeight: 800,
      }}
    >
      {initials(name)}
    </div>
  );
}

export async function kitImage(piece: KitPiece, store: KitStore, base: string): Promise<Response> {
  const size = KIT_PIECES.find((p) => p.id === piece)!;
  const color = validColor(store.brandColor);
  const on = readableOn(color);
  const copy = kitCopy(store.kind);
  const display = kitDisplayUrl(base, store.slug);
  const headers = {
    "Content-Type": "image/png",
    "Cache-Control": "private, no-store",
    "Content-Disposition": `inline; filename="${kitFilename(store.slug, piece)}"`,
  };
  const poster = piece === "cartaz";
  const [qr, logo, brand] = await Promise.all([
    qrPng(kitUrl(base, store.slug), poster ? 720 : 560),
    remotePng(store.logoUrl, poster ? 180 : 200, poster ? 180 : 200),
    brandLogoPng("vermelho"),
  ]);
  const name = clip(store.name, poster ? 44 : 38);

  if (poster)
    return pngResponse(
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#FFFFFF", fontFamily: "Inter" }}>
        {/* faixa da loja */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "70px 80px 60px", background: color, color: on }}>
          <Logo src={logo} name={store.name} size={180} color={color} onColor={on} />
          <div style={{ display: "flex", marginTop: 28, fontSize: 46, fontWeight: 600, textAlign: "center" }}>{name}</div>
          <div style={{ display: "flex", marginTop: 26, fontSize: 104, fontWeight: 800, letterSpacing: -3, textAlign: "center", lineHeight: 1.02 }}>{copy.title}</div>
          <div style={{ display: "flex", marginTop: 22, fontSize: 36, textAlign: "center", opacity: 0.92 }}>{copy.subtitle}</div>
        </div>
        {/* código */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", flex: 1, padding: "56px 80px 0" }}>
          <div style={{ display: "flex", padding: 18, borderRadius: 36, border: `8px solid ${INK}`, background: "#FFFFFF" }}>
            <img src={qr} width={640} height={640} alt="" />
          </div>
          <div style={{ display: "flex", marginTop: 30, fontSize: 32, color: "#6B6B6B" }}>ou acesse</div>
          <div style={{ display: "flex", marginTop: 14, fontSize: display.length > 42 ? 34 : 44, fontWeight: 800, color: INK }}>{display}</div>
          <div style={{ display: "flex", marginTop: 44, width: "100%", justifyContent: "space-between" }}>
            {copy.steps.map((s, i) => (
              <div key={s} style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 330 }}>
                <div style={{ display: "flex", width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center", background: INK, color: "#FFFFFF", fontSize: 32, fontWeight: 800 }}>
                  {i + 1}
                </div>
                <div style={{ display: "flex", marginTop: 14, fontSize: 28, color: INK, textAlign: "center", lineHeight: 1.25 }}>{s}</div>
              </div>
            ))}
          </div>
        </div>
        {/* marca */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 18, padding: "36px 0 48px" }}>
          {brand ? <img src={brand} width={196} height={50} alt="vitraa" /> : <span style={{ fontSize: 40, fontWeight: 800, color: RED }}>vitraa</span>}
          <span style={{ fontSize: 28, color: "#6B6B6B" }}>o comércio da cidade no celular</span>
        </div>
      </div>,
      size,
      headers,
    );

  return pngResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", background: color, color: on, fontFamily: "Inter", padding: "150px 80px 110px" }}>
      <Logo src={logo} name={store.name} size={200} color={color} onColor={on} />
      <div style={{ display: "flex", marginTop: 34, fontSize: 50, fontWeight: 600, textAlign: "center" }}>{name}</div>
      <div style={{ display: "flex", marginTop: 40, fontSize: 116, fontWeight: 800, letterSpacing: -3, textAlign: "center", lineHeight: 1.02 }}>{copy.title}</div>
      <div style={{ display: "flex", marginTop: 26, fontSize: 40, textAlign: "center", opacity: 0.92 }}>{copy.subtitle}</div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginTop: 70, padding: "34px 34px 30px", borderRadius: 48, background: "#FFFFFF" }}>
        <img src={qr} width={520} height={520} alt="" />
        <div style={{ display: "flex", marginTop: 14, fontSize: display.length > 36 ? 30 : 38, fontWeight: 800, color: INK }}>{display}</div>
      </div>
      <div style={{ display: "flex", flex: 1 }} />
      {/* marca numa pílula branca: o logo vermelho lê bem sobre qualquer cor de loja */}
      <div style={{ display: "flex", alignItems: "center", gap: 18, padding: "22px 40px", borderRadius: 60, background: "#FFFFFF" }}>
        {brand ? <img src={brand} width={196} height={50} alt="vitraa" /> : <span style={{ fontSize: 40, fontWeight: 800, color: RED }}>vitraa</span>}
        <span style={{ fontSize: 30, color: "#6B6B6B" }}>o comércio da cidade no celular</span>
      </div>
    </div>,
    size,
    headers,
  );
}

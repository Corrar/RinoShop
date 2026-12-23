/* eslint-disable @next/next/no-img-element */
import { db } from "@/lib/db";
import { visibleStoreWhere } from "@/lib/billing";
import { brandLogoPng, BrandBar, clip, emojiPng, INK, ogResponse, remotePng } from "@/lib/og";
import { initials, readableOn } from "@/lib/utils";
import { cleanKind, KIND_EMOJI, STATUS_LABEL, vehicleLine, vehiclePriceText, visibleVehicles } from "@/lib/vehicles";

/* Prévia de um veículo (link /loja/<slug>?veiculo=<id>): foto, nome, ano, preço e loja */
export const revalidate = 3600;

export async function GET(_req: Request, ctx: RouteContext<"/og/veiculo/[id]">) {
  const { id } = await ctx.params;
  const visible = await visibleStoreWhere();
  const row = await db.vehicle.findFirst({
    where: { id, store: { AND: [visible, { sellsVehicles: true }] } },
    include: { store: { select: { name: true, logoUrl: true, brandColor: true } } },
  });
  // mesma regra da página: vendido sai sem preço e some depois do prazo
  const [v] = row ? visibleVehicles([row], { whatsapp: null, phone: null }, new Date()) : [];
  const brand = await brandLogoPng("vermelho");
  if (!row || !v) {
    return ogResponse(
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#FFFFFF", fontFamily: "Inter" }}>
        <BrandBar logo={brand} cta="o comércio da Região num só app" />
      </div>,
    );
  }

  const color = row.store.brandColor || "#EE5641";
  const [photo, art, logo] = await Promise.all([
    remotePng(v.images[0] ?? null, 640, 630),
    v.images[0] ? Promise.resolve(null) : emojiPng(KIND_EMOJI[cleanKind(v.kind)], 280),
    remotePng(row.store.logoUrl, 64, 64),
  ]);
  const name = clip(v.title, 44);
  const line = vehicleLine(v);

  return ogResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", background: "#FFFFFF", fontFamily: "Inter" }}>
      <div style={{ display: "flex", position: "relative", width: 640, height: "100%", background: "#F2F2F2", alignItems: "center", justifyContent: "center" }}>
        {photo ? (
          <img src={photo} width={640} height={630} alt="" style={{ position: "absolute", inset: 0 }} />
        ) : art ? (
          <img src={art} width={280} height={280} alt="" />
        ) : null}
        {v.status !== "AVAILABLE" && (
          <div style={{ position: "absolute", left: 32, top: 32, display: "flex", height: 56, padding: "0 24px", alignItems: "center", borderRadius: 28, background: v.status === "SOLD" ? INK : "#FFB938", color: v.status === "SOLD" ? "#FFFFFF" : INK, fontSize: 28, fontWeight: 800 }}>
            {STATUS_LABEL[v.status]}
          </div>
        )}
      </div>

      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 560, padding: "56px 48px 52px 48px" }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            {logo ? (
              <img src={logo} width={52} height={52} style={{ borderRadius: 26, border: "2px solid #EDEDED" }} alt="" />
            ) : (
              <div style={{ width: 52, height: 52, borderRadius: 26, background: color, color: readableOn(color), display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, fontWeight: 800 }}>
                {initials(row.store.name)}
              </div>
            )}
            <span style={{ fontSize: 26, fontWeight: 600, color: "#3F3F3F" }}>{clip(row.store.name, 26)}</span>
          </div>
          <span style={{ marginTop: 28, fontSize: name.length > 22 ? 48 : 58, fontWeight: 800, color: INK, lineHeight: 1.06, letterSpacing: -1.6 }}>{name}</span>
          {line && <span style={{ marginTop: 16, fontSize: 27, color: "#6B6B6B", lineHeight: 1.3 }}>{line}</span>}
          {v.status !== "SOLD" && <span style={{ marginTop: 26, fontSize: 54, fontWeight: 800, color: INK, letterSpacing: -1 }}>{vehiclePriceText(v.price)}</span>}
          {v.acceptsTrade && <span style={{ marginTop: 10, fontSize: 26, fontWeight: 600, color: "#13804B" }}>Aceita troca</span>}
        </div>
        <BrandBar logo={brand} cta="Negocie pelo WhatsApp" />
      </div>
    </div>,
  );
}

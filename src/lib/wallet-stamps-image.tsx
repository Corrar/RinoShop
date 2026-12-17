import "server-only";

import { createElement, type CSSProperties } from "react";
import * as cakeSlice from "lucide-react/icons/cake-slice";
import * as check from "lucide-react/icons/check";
import * as coffee from "lucide-react/icons/coffee";
import * as gift from "lucide-react/icons/gift";
import * as heart from "lucide-react/icons/heart";
import * as pawPrint from "lucide-react/icons/paw-print";
import * as pizza from "lucide-react/icons/pizza";
import * as scissors from "lucide-react/icons/scissors";
import * as sparkles from "lucide-react/icons/sparkles";
import * as star from "lucide-react/icons/star";
import { contrastRatio, stampGrid, type CardLook, type StampIcon } from "./loyalty-look";
import { pngResponse, remotePng } from "./og";

/* Faixa de selos da Carteira do Google (imagem principal do cartão): os mesmos selos do app,
   desenhados no servidor. Sem nome nem dado do cliente. */

export const STAMPS_SIZE = { width: 1032, height: 336 };

/* Os componentes do lucide pedem contexto do React, que o gerador de imagem não tem: aqui o
   desenho é o mesmo (os traços que o próprio lucide publica), num <svg> simples. */
type IconNode = [string, Record<string, string>][];
const nodeOf = (m: unknown) => (m as { __iconData: { node: IconNode } }).__iconData.node;

function Svg({ icon, size, color, strokeWidth }: { icon: IconNode; size: number; color: string; strokeWidth: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      {icon.map(([tag, { key, ...attrs }], i) => createElement(tag, { key: key ?? i, ...attrs }))}
    </svg>
  );
}

const ICONS: Record<Exclude<StampIcon, "logo">, IconNode> = {
  check: nodeOf(check),
  star: nodeOf(star),
  heart: nodeOf(heart),
  coffee: nodeOf(coffee),
  pizza: nodeOf(pizza),
  cake: nodeOf(cakeSlice),
  paw: nodeOf(pawPrint),
  scissors: nodeOf(scissors),
};
const GIFT = nodeOf(gift);
const SPARKLES = nodeOf(sparkles);

/** a cor puxada 10% para o preto */
function darker(hex: string, t = 0.1) {
  const c = [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - t)));
  return `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * Fundo da faixa: a cor do cartão 10% mais escura (separa a faixa do topo do cartão), mas só
 * quando os selos continuam visíveis em cima; senão (visual Claro, cores claras) fica a cor do cartão.
 */
export function stripBackground(look: Pick<CardLook, "background" | "stampFill" | "stampEmpty">): string {
  const dim = darker(look.background);
  const ok = contrastRatio(look.stampFill, dim) >= 2 && contrastRatio(look.stampEmpty, dim) >= Math.min(2.5, contrastRatio(look.stampEmpty, look.background));
  return ok ? dim : look.background;
}

export type StampsImageInput = { look: CardLook; goal: number; stamps: number; rewardReady: boolean; logoUrl: string | null };

/** desenha a faixa (PNG 1032×336); um link por versão, então pode ficar em cache para sempre */
export async function stampsImage({ look, goal, stamps, rewardReady, logoUrl }: StampsImageInput): Promise<Response> {
  const { width, height } = STAMPS_SIZE;
  const filled = rewardReady ? goal : Math.max(0, Math.min(stamps, goal));
  // a faixa não tem foto: o visual "foto" usa a grade do visual "cor"
  const { rows, perRow } = stampGrid(goal, look.style === "photo" ? "color" : look.style);
  const pill = rewardReady ? 64 : 0;
  const padX = 56;
  const padY = 34;
  const gap = rows === 1 ? 18 : 14;
  const availH = height - padY * 2 - pill;
  const availW = width - padX * 2;
  const size = Math.floor(Math.min(92, (availH - gap * (rows - 1)) / rows, (availW - gap * (perRow - 1)) / perRow));
  const rowWidth = perRow * size + (perRow - 1) * gap;
  const logo = look.icon === "logo" ? await remotePng(logoUrl, size * 2, size * 2) : null;
  const icon = ICONS[look.icon === "logo" ? "check" : look.icon];
  const glyph = Math.round(size * 0.5);
  const light = look.style === "light";

  const node = (
    <div style={{ display: "flex", position: "relative", width, height, background: stripBackground(look), overflow: "hidden", fontFamily: "Inter" }}>
      {/* dois círculos translúcidos de fundo */}
      <div style={circle(-120, -150, 420, light ? "rgba(0,0,0,.035)" : "rgba(255,255,255,.07)")} />
      <div style={circle(760, 150, 360, light ? "rgba(0,0,0,.03)" : "rgba(255,255,255,.05)")} />
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: "100%", height: "100%", padding: `${padY}px ${padX}px` }}>
        {rewardReady ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              height: 44,
              marginBottom: pill - 44,
              padding: "0 22px",
              borderRadius: 22,
              background: look.stampFill,
              color: look.stampGlyph,
              fontSize: 22,
              fontWeight: 600,
            }}
          >
            <Svg icon={SPARKLES} size={22} color={look.stampGlyph} strokeWidth={2.4} />
            Prêmio liberado
          </div>
        ) : null}
        <div style={{ display: "flex", flexWrap: "wrap", gap, width: rowWidth + 1, justifyContent: "flex-start" }}>
          {Array.from({ length: goal }, (_, i) => {
            const on = i < filled;
            const last = i === goal - 1;
            const box: CSSProperties = {
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: size,
              height: size,
              borderRadius: last ? Math.round(size * 0.3) : size,
              overflow: "hidden",
            };
            if (on) {
              return (
                <div key={i} style={{ ...box, background: look.stampFill }}>
                  {last ? (
                    <Svg icon={GIFT} size={glyph} color={look.stampGlyph} strokeWidth={2.2} />
                  ) : logo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={logo} width={size} height={size} alt="" style={{ borderRadius: size }} />
                  ) : (
                    <Svg icon={icon} size={glyph} color={look.stampGlyph} strokeWidth={2.4} />
                  )}
                </div>
              );
            }
            return (
              <div key={i} style={{ ...box, border: `3px solid ${look.stampEmpty}88`, color: look.stampEmpty, fontSize: Math.round(size * 0.3), fontWeight: 600 }}>
                {last ? <Svg icon={GIFT} size={glyph} color={look.stampEmpty} strokeWidth={2} /> : String(i + 1)}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );

  // desenha tudo aqui (em vez de entregar o fluxo): um erro do gerador vira exceção tratável
  const drawn = await pngResponse(node, { width, height }, {});
  return new Response(await drawn.arrayBuffer(), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}

function circle(left: number, top: number, d: number, background: string): CSSProperties {
  return { display: "flex", position: "absolute", left, top, width: d, height: d, borderRadius: d, background };
}

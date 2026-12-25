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
import * as star from "lucide-react/icons/star";
import { contrastRatio, WHITE, walletStampGrid, type CardLook, type StampIcon } from "./loyalty-look";
import { pngResponse, remotePng } from "./og";

/* Faixa de selos da Carteira do Google (imagem principal do cartão), desenhada no servidor. Sem
   nome nem dado do cliente, e sem texto (regra do Google para esta imagem): quanto falta e o
   prêmio vão nos campos do cartão. A largura é a do Google; a altura segue o número de linhas. */

const WIDTH = 1032;
const PAD = 76;
const GAP = 28;
/** visual "foto": altura da capa no alto da faixa */
const PHOTO = 380;

function layout(goal: number, photo: boolean) {
  const { rows, perRow } = walletStampGrid(goal);
  const size = Math.floor(Math.min(150, (WIDTH - PAD * 2 - GAP * (perRow - 1)) / perRow));
  const grid = rows * size + (rows - 1) * GAP;
  const top = photo ? PHOTO - 60 : 0;
  return { perRow, size, top, height: Math.max(336, grid + PAD * 2) + top };
}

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

/** a cor puxada 10% para o preto */
function darker(hex: string, t = 0.1) {
  const c = [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - t)));
  return `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * Fundo da faixa: a cor do cartão 10% mais escura (separa a faixa do topo do cartão). Em cartão
 * claro fica a própria cor: escurecer branco daria um cinza pesado.
 */
export function stripBackground(look: Pick<CardLook, "background">): string {
  return contrastRatio(WHITE, look.background) >= 3 ? darker(look.background) : look.background;
}

export type StampsImageInput = {
  /** já com as cores da Carteira (walletLook) */
  look: CardLook;
  goal: number;
  stamps: number;
  rewardReady: boolean;
  logoUrl: string | null;
  coverUrl: string | null;
};

/** desenha a faixa (PNG com 1032 de largura); um link por versão, então pode ficar em cache para sempre */
export async function stampsImage({ look, goal, stamps, rewardReady, logoUrl, coverUrl }: StampsImageInput): Promise<Response> {
  const filled = rewardReady ? goal : Math.max(0, Math.min(stamps, goal));
  const wantPhoto = look.style === "photo";
  const wantLogo = look.icon === "logo";
  const [cover, logo] = await Promise.all([wantPhoto ? remotePng(coverUrl, WIDTH, PHOTO) : null, wantLogo ? remotePng(logoUrl, 300, 300) : null]);
  // sem a capa, a faixa sai no tamanho normal
  const { perRow, size, top, height } = layout(goal, Boolean(cover));
  const icon = ICONS[look.icon === "logo" ? "check" : look.icon];
  const glyph = Math.round(size * 0.46);
  const bg = stripBackground(look);
  // fundo escuro: desce mais um pouco até embaixo, e os selos brancos saltam
  const deep = contrastRatio(WHITE, bg) >= 3;
  const soft = (a: number) => (deep ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a / 2})`);

  const node = (
    <div style={{ display: "flex", position: "relative", width: WIDTH, height, background: deep ? `linear-gradient(180deg, ${bg} ${cover ? Math.round((PHOTO / height) * 100) : 0}%, ${darker(bg, 0.22)})` : bg, overflow: "hidden" }}>
      {/* dois círculos translúcidos, os mesmos do cartão do app */}
      {cover ? null : <div style={circle(WIDTH - 520, height - 420, 760, soft(0.05))} />}
      {cover ? null : <div style={circle(-190, -260, 520, soft(0.05))} />}
      {cover ? (
        <div style={{ display: "flex", position: "absolute", left: 0, top: 0, width: WIDTH, height: PHOTO }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={cover} width={WIDTH} height={PHOTO} alt="" />
          <div style={{ display: "flex", position: "absolute", left: 0, top: 0, width: WIDTH, height: PHOTO, background: `linear-gradient(180deg, ${bg}00 35%, ${bg})` }} />
        </div>
      ) : null}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: WIDTH, height, paddingTop: top }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: GAP, width: perRow * size + (perRow - 1) * GAP + 1, justifyContent: "center" }}>
          {Array.from({ length: goal }, (_, i) => {
            const on = i < filled;
            const last = i === goal - 1;
            const next = i === filled;
            const box: CSSProperties = {
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: size,
              height: size,
              borderRadius: last ? Math.round(size * 0.3) : size,
              overflow: "hidden",
            };
            const art =
              logo && !last ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logo} width={size} height={size} alt="" style={{ borderRadius: size, opacity: on ? 1 : 0.3 }} />
              ) : (
                <Svg icon={last ? GIFT : icon} size={glyph} color={on ? look.stampGlyph : look.stampEmpty} strokeWidth={2.1} />
              );
            if (on) return <div key={i} style={{ ...box, background: look.stampFill }}>{art}</div>;
            // o próximo selo e o presente têm o anel mais forte: mostram o caminho
            return (
              <div key={i} style={{ ...box, background: soft(0.1), border: `4px solid ${look.stampEmpty}${next || last ? "d9" : "59"}` }}>
                <div style={{ display: "flex", opacity: last ? 1 : next ? 0.8 : 0.45 }}>{art}</div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );

  // desenha tudo aqui (em vez de entregar o fluxo): um erro do gerador vira exceção tratável
  const drawn = await pngResponse(node, { width: WIDTH, height }, {});
  return new Response(await drawn.arrayBuffer(), {
    headers: {
      "Content-Type": "image/png",
      // capa ou logo que não baixou agora: esta versão não pode ficar guardada
      "Cache-Control": (wantPhoto && !cover) || (wantLogo && !logo) ? "public, max-age=300" : "public, max-age=31536000, immutable",
    },
  });
}

function circle(left: number, top: number, d: number, background: string): CSSProperties {
  return { display: "flex", position: "absolute", left, top, width: d, height: d, borderRadius: d, background };
}

/**
 * Item "voando" até a sacola, no estilo iFood: uma miniatura redonda da arte do
 * produto sai de onde o cliente tocou, dá um pulinho e cai num arco até o ícone
 * da sacola visível (barra no celular, painel no desktop). Quando chega, avisa
 * com o evento CART_LAND: a barra pula, o número troca e o total rola.
 * Só decoração: com movimento reduzido, ou sem alvo na tela, avisa na hora.
 */

type Box = { left: number; top: number; width: number; height: number };

/** Evento disparado quando o item "cai" na sacola */
export const CART_LAND = "rs:cart-land";

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Trajetória: miniatura de tamanho fixo, deslocamento, pulinho e duração */
export function flightPlan(from: Box, to: Box) {
  const size = clamp(Math.min(from.width, from.height), 52, 84);
  const cx = from.left + from.width / 2;
  const cy = from.top + from.height / 2;
  const dx = to.left + to.width / 2 - cx;
  const dy = to.top + to.height / 2 - cy;
  return {
    size,
    x: cx - size / 2,
    y: cy - size / 2,
    dx,
    dy,
    endScale: 22 / size,
    // indo para baixo (celular): sobe um pouco antes de cair; para cima: quase reto
    hop: dy > 0 ? clamp(dy * 0.14, 36, 96) : 24,
    duration: Math.round(clamp(480 + Math.hypot(dx, dy) * 0.4, 480, 820)),
  };
}

/** Valor do total no instante p (0 a 1): rápido no começo, assenta no fim, em centavos */
export function rollValue(from: number, to: number, p: number) {
  const e = 1 - (1 - clamp(p, 0, 1)) ** 3;
  return Math.round((from + (to - from) * e) * 100) / 100;
}

export const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** itens a caminho da sacola agora */
let flying = 0;
export const itemFlying = () => flying > 0;

/** Avisa a sacola que um item chegou (barra pula, número e total atualizam) */
export function cartLanded() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(CART_LAND));
}

/** o item que estava a caminho chegou */
function arrived() {
  flying--;
  cartLanded();
}

export function flyToCart(from: Element | null) {
  if (typeof window === "undefined") return;
  flying++;
  const src = from?.getBoundingClientRect();
  if (!from || !src || src.width === 0 || src.height === 0 || reducedMotion()) {
    arrived();
    return;
  }
  // a foto (ou o emoji) da arte, sem botões nem ids repetidos
  const ghost = from.cloneNode(true) as HTMLElement;
  ghost.removeAttribute("id");
  ghost.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
  ghost.querySelectorAll("button, a").forEach((n) => n.remove());

  // espera a sacola aparecer (no primeiro item a barra ainda nem existe)
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const target = Array.from(document.querySelectorAll<HTMLElement>("[data-cart-target]"))
        .map((el) => el.getBoundingClientRect())
        .find((r) => r.width > 0 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth);
      if (!target) {
        arrived();
        return;
      }
      const f = flightPlan(src, target);

      // eixo X e eixo Y em camadas separadas: X anda constante, Y sobe e cai (arco)
      const lane = document.createElement("div");
      lane.setAttribute("aria-hidden", "true");
      Object.assign(lane.style, {
        position: "fixed",
        left: `${f.x}px`,
        top: `${f.y}px`,
        width: `${f.size}px`,
        height: `${f.size}px`,
        zIndex: "90",
        pointerEvents: "none",
        willChange: "transform",
      } satisfies Partial<CSSStyleDeclaration>);
      const ball = document.createElement("div");
      Object.assign(ball.style, {
        position: "absolute",
        inset: "0",
        borderRadius: "9999px",
        overflow: "hidden",
        background: "var(--color-card, #fff)",
        boxShadow: "0 0 0 3px #fff, 0 12px 28px rgb(0 0 0 / .22)",
        willChange: "transform, opacity",
      } satisfies Partial<CSSStyleDeclaration>);
      // a arte grande cabe na bolinha: escala proporcional, centralizada
      const fit = f.size / Math.min(src.width, src.height);
      Object.assign(ghost.style, {
        position: "absolute",
        left: "50%",
        top: "50%",
        width: `${src.width}px`,
        height: `${src.height}px`,
        margin: "0",
        transform: `translate(-50%, -50%) scale(${fit})`,
      });
      ball.appendChild(ghost);
      lane.appendChild(ball);
      document.body.appendChild(lane);

      const opts = { duration: f.duration, fill: "forwards" as const };
      lane.animate([{ transform: "translateX(0)" }, { transform: `translateX(${f.dx}px)` }], {
        ...opts,
        easing: "cubic-bezier(.4,0,.6,1)",
      });
      const fall = ball.animate(
        [
          // nasce com um "pop", sobe o pulinho e cai acelerando na sacola
          { transform: "translateY(0) scale(.7)", opacity: 0.6, easing: "cubic-bezier(.2,.9,.3,1)" },
          { transform: "translateY(0) scale(1.08)", opacity: 1, offset: 0.12, easing: "cubic-bezier(.3,.7,.4,1)" },
          { transform: `translateY(${-f.hop}px) scale(.82)`, offset: 0.38, easing: "cubic-bezier(.55,0,.85,.4)" },
          { transform: `translateY(${f.dy}px) scale(${f.endScale})`, opacity: 0.9 },
        ],
        opts,
      );
      let done = false;
      const end = () => {
        if (done) return;
        done = true;
        lane.remove();
        arrived();
      };
      fall.onfinish = end;
      fall.oncancel = end;
      setTimeout(end, f.duration + 400);
    }),
  );
}

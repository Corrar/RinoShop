/**
 * Item "voando" até a sacola: uma bolinha com a arte do produto sai de onde o
 * cliente tocou e cai no ícone da sacola visível (barra no celular, painel no
 * desktop). Só decoração: com movimento reduzido, ou sem alvo na tela, não faz nada.
 */
export function flyToCart(from: Element | null) {
  if (!from || typeof window === "undefined") return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const src = from.getBoundingClientRect();
  if (src.width === 0 || src.height === 0) return;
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
      if (!target) return;

      const size = Math.min(src.width, src.height, 140);
      const wrap = document.createElement("div");
      wrap.setAttribute("aria-hidden", "true");
      Object.assign(wrap.style, {
        position: "fixed",
        left: `${src.left + src.width / 2 - size / 2}px`,
        top: `${src.top + src.height / 2 - size / 2}px`,
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: "9999px",
        overflow: "hidden",
        zIndex: "90",
        pointerEvents: "none",
        boxShadow: "0 10px 30px rgb(0 0 0 / .18)",
        willChange: "transform, opacity",
      } satisfies Partial<CSSStyleDeclaration>);
      Object.assign(ghost.style, {
        position: "absolute",
        left: `${size / 2 - src.width / 2}px`,
        top: `${size / 2 - src.height / 2}px`,
        width: `${src.width}px`,
        height: `${src.height}px`,
        margin: "0",
      });
      wrap.appendChild(ghost);
      document.body.appendChild(wrap);

      const dx = target.left + target.width / 2 - (src.left + src.width / 2);
      const dy = target.top + target.height / 2 - (src.top + src.height / 2);
      const end = Math.max(0.12, 20 / size);
      // arco: sobe um pouco antes de cair na sacola
      const lift = Math.min(120, Math.abs(dy) * 0.35 + 40);
      const anim = wrap.animate(
        [
          { transform: "translate(0, 0) scale(1)", opacity: 1 },
          { transform: `translate(${dx * 0.5}px, ${Math.min(0, dy) * 0.5 - lift}px) scale(${Math.max(end, 0.45)})`, opacity: 1, offset: 0.45 },
          { transform: `translate(${dx}px, ${dy}px) scale(${end})`, opacity: 0.4 },
        ],
        { duration: 640, easing: "cubic-bezier(.45,0,.55,1)", fill: "forwards" },
      );
      const done = () => wrap.remove();
      anim.onfinish = done;
      anim.oncancel = done;
      setTimeout(done, 1200);
    }),
  );
}

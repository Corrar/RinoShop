"use client";

import { useEffect, useRef, useState } from "react";
import { useStorePage } from "@/components/site/cart/cart-context";
import { toast } from "@/components/ui/toast";
import { takeHash } from "@/lib/url-param";

/* Rolagem do cardápio: barra fixa, aba acesa conforme a seção na tela e âncoras. Serve ao cardápio comum e à loja de roupa */

const rootVar = (name: string, fallback: number) => {
  const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
  return Number.isFinite(v) ? v : fallback;
};

/** `tabKey` = ids das abas separados por "|" */
export function useMenuNav(tabKey: string) {
  const [active, setActive] = useState<string | null>(null);
  const rootRef = useRef<HTMLElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const lockUntil = useRef(0);

  /* altura do cabeçalho do site (fixo) e da barra de abas → variáveis CSS */
  useEffect(() => {
    const root = document.documentElement;
    const header = document.querySelector<HTMLElement>("body header");
    const bar = barRef.current;
    function measure() {
      let h = 0;
      if (header) {
        const pos = getComputedStyle(header).position;
        if (pos === "sticky" || pos === "fixed") h = Math.max(0, header.getBoundingClientRect().bottom);
      }
      // sem cabeçalho fixo (celular), a barra do cardápio para abaixo do relógio
      h = Math.max(h, parseFloat(getComputedStyle(root).getPropertyValue("--safe-top")) || 0);
      root.style.setProperty("--rs-header", `${Math.round(h)}px`);
      root.style.setProperty("--rs-sticky", `${Math.round(h + (bar?.offsetHeight ?? 52) + 14)}px`);
    }
    measure();
    const ro = new ResizeObserver(measure);
    if (header) ro.observe(header);
    if (bar) ro.observe(bar);
    return () => ro.disconnect();
  }, []);

  /* scroll-spy */
  useEffect(() => {
    const ids = tabKey ? tabKey.split("|") : [];
    let raf = 0;
    function compute() {
      raf = 0;
      if (Date.now() < lockUntil.current) return;
      const offset = rootVar("--rs-sticky", 130);
      let current: string | null = ids[0] ?? null;
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top - offset <= 8) current = id;
      }
      setActive((prev) => (prev === current ? prev : current));
    }
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(compute);
    };
    const onEnd = () => {
      lockUntil.current = 0;
      onScroll();
    };
    raf = requestAnimationFrame(compute);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scrollend", onEnd);
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("scrollend", onEnd);
      window.removeEventListener("resize", onScroll);
    };
  }, [tabKey]);

  function goTo(id: string) {
    const el = document.getElementById(id);
    if (!el) return;
    lockUntil.current = Date.now() + 1200;
    setActive(id);
    const top = el.getBoundingClientRect().top + window.scrollY - rootVar("--rs-sticky", 130) + 4;
    window.scrollTo({ top, behavior: "smooth" });
  }

  /** mantém os resultados à vista quando se busca com a página rolada */
  function keepInView() {
    const root = rootRef.current;
    if (!root) return;
    const top = root.getBoundingClientRect().top + window.scrollY - rootVar("--rs-header", 64) - 8;
    if (window.scrollY > top) window.scrollTo({ top, behavior: "auto" });
  }

  return { rootRef, barRef, active, goTo, keepInView };
}

/** Links que abrem ou mostram um produto. `sold`: a loja de roupa mostra que a peça foi vendida, no lugar da ficha */
export function useProductLink(sold?: (productId: string) => boolean) {
  const { products, enabled, openProduct } = useStorePage();
  /* #p-<id>: rola até o produto e pisca um destaque */
  useEffect(() => {
    let timer = 0;
    function go() {
      let id = takeHash();
      // ?produto=<id> (link de produto compartilhado): abre o produto e limpa a URL
      const qs = new URLSearchParams(window.location.search);
      const shared = qs.get("produto");
      if (shared) {
        qs.delete("produto");
        const rest = qs.toString();
        history.replaceState(null, "", `${window.location.pathname}${rest ? `?${rest}` : ""}`);
        id = `add-${shared}`;
      }
      if (sold && /^(add|p)-./.test(id) && sold(id.slice(id.indexOf("-") + 1))) return;
      // #add-<id> (botão "+" dos cartões da home): abre o produto direto
      if (id.startsWith("add-")) {
        const pid = id.slice(4);
        const p = products.find((x) => x.id === pid);
        id = `p-${pid}`;
        if (!p) {
          toast.error("Esse produto não está disponível agora. Veja as outras opções da loja.");
          return;
        }
        // indisponível: abre igual, com "Avise-me quando voltar" no lugar de adicionar
        if (enabled || !p.available) {
          openProduct(pid);
          return;
        }
      }
      // #avaliacoes (estrelas de "Meus pedidos"): na navegação dentro do app o
      // navegador não rola sozinho até a âncora
      if (id === "avaliacoes") {
        document.getElementById(id)?.scrollIntoView({ block: "start", behavior: "smooth" });
        return;
      }
      if (!id.startsWith("p-")) return;
      const el = document.getElementById(id);
      if (!el) return;
      el.scrollIntoView({ block: "center", behavior: "smooth" });
      el.dataset.flash = "false";
      void el.offsetWidth; // reinicia a animação
      el.dataset.flash = "true";
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        el.dataset.flash = "false";
      }, 2600);
    }
    const start = window.setTimeout(go, 150);
    window.addEventListener("hashchange", go);
    return () => {
      window.clearTimeout(start);
      window.clearTimeout(timer);
      window.removeEventListener("hashchange", go);
    };
    // roda só na chegada à página e quando a âncora muda
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
